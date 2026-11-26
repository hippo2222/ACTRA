/**
 * Visual Gate Audit Script for Wave 3 Phase 3B screens:
 * - ImageLabelUI (L1 before/after, L1 dense 10-zone scrollable pool before/after, L2 before/after)
 * - ClickUI (L1 before/after, L2 click+label before/after, L3 outline+label before/after)
 * - DrawUI (L1 contour before/after, L2 contour+label before/after)
 * - S3 (2-task mixed 720/800, 3-iteration progression 0->50->100%, 100% perfect zero-errors state)
 *
 * Usage:
 *   VG_OUT_DIR=artifacts/visual_gate/before_w3b node tests/visual_gate/audit_wave3b_screens.mjs
 *   node tests/visual_gate/audit_wave3b_screens.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runWholeRootSensors } from "./whole_root_sensors.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const BASE_URL = process.env.VG_BASE_URL || process.env.ACTRA_BASE_URL || "http://127.0.0.1:8000";
const OUT_DIR = process.env.VG_OUT_DIR
  ? path.resolve(REPO_ROOT, process.env.VG_OUT_DIR)
  : path.join(REPO_ROOT, "artifacts", "visual_gate");
const CROPS_DIR = process.env.VG_CROPS_DIR
  ? path.resolve(REPO_ROOT, process.env.VG_CROPS_DIR)
  : path.join(OUT_DIR, "crops");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(CROPS_DIR, { recursive: true });

const { chromium } = await import(pathToFileURL(path.join(REPO_ROOT, "node_modules/playwright/index.mjs")).href);
const { makeRunId, waitForPageStable } = await import(pathToFileURL(path.join(REPO_ROOT, "tests/complex_audit/helpers/base.mjs")).href);
const { bootstrapHostedAuthSession, ensureHostedBrowserAuth, maybeAttachAuthHeaders, registerRuntimeContext } = await import(
  pathToFileURL(path.join(REPO_ROOT, "tests/complex_audit/helpers/runtime_context.mjs")).href
);
const { fetchJson, assertApiOk } = await import(pathToFileURL(path.join(REPO_ROOT, "tests/complex_audit/helpers/data_seed.mjs")).href);

const RUN_ID = makeRunId("vg3b");

async function ensureModuleTopic(moduleId, topicId) {
  await fetchJson(BASE_URL, "/api/editor/module/new", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: moduleId }),
  });
  await fetchJson(BASE_URL, "/api/editor/topic/new", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ module_id: moduleId, name: topicId }),
  });
}

async function saveTask(moduleId, topicId, taskId, payload) {
  const res = await fetchJson(
    BASE_URL,
    `/api/editor/task/${encodeURIComponent(moduleId)}/${encodeURIComponent(topicId)}/${encodeURIComponent(taskId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return assertApiOk(res, `saveTask_${moduleId}_${taskId}`);
}

async function createComplex(complexId, name, taskRefs, settingsOverrides = {}) {
  const res = await fetchJson(BASE_URL, "/api/complexes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: complexId,
      name,
      description: "Visual gate Wave 3B test complex",
      tasks: taskRefs,
      chains: [taskRefs],
      settings: {
        max_iterations: 1,
        adaptive_difficulty: false,
        escalation_on_success: false,
        error_pool_enabled: false,
        smart_retry_max_copies_per_task: 0,
        smart_retry_training_control_enabled: false,
        ...settingsOverrides,
      },
      created_via: "manual_editor",
    }),
  });
  return assertApiOk(res, `create_${complexId}`);
}

async function startComplex(page, complexId, startOptions = {}) {
  await ensureHostedBrowserAuth(page, BASE_URL, studentAuth);
  const startRes = await fetchJson(BASE_URL, `/api/session/${encodeURIComponent(complexId)}/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ force: true, start_iteration: 1, ...startOptions }),
  });
  const data = assertApiOk(startRes, `start_${complexId}`);
  const sessionId = data.session_id || data.session?.session_id || data.id;
  await page.goto(`${BASE_URL}/session/${encodeURIComponent(sessionId)}`);
  await waitForPageStable(page);
  return sessionId;
}

async function deleteComplexSafe(complexId) {
  if (!complexId) return;
  try {
    await fetchJson(BASE_URL, `/api/complexes/${encodeURIComponent(complexId)}`, { method: "DELETE" });
  } catch (_) {}
}

async function uploadEditorSvg(moduleId, topicId, taskId, filename, svgMarkup) {
  const form = new FormData();
  form.set("module", moduleId);
  form.set("topic", topicId);
  form.set("task", taskId);
  form.set("file", new Blob([svgMarkup], { type: "image/svg+xml" }), filename);
  const res = await fetch(`${BASE_URL}/api/editor/upload-image`, {
    method: "POST",
    headers: maybeAttachAuthHeaders(BASE_URL, {}),
    body: form,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload || payload.ok === false) {
    throw new Error(`uploadEditorSvg failed (${res.status}): ${JSON.stringify(payload)}`);
  }
  return {
    asset_id: String(payload.asset_id || ""),
    asset_url: String(payload.asset_url || ""),
  };
}

function makeCellDiagramSvg(tag) {
  return `<!-- ${RUN_ID}-${tag} -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
  <rect width="800" height="500" fill="#f8fafc"/>
  <!-- Plant cell wall & membrane -->
  <rect x="60" y="40" width="680" height="420" rx="48" fill="#ecfdf5" stroke="#059669" stroke-width="8"/>
  <rect x="78" y="58" width="644" height="384" rx="38" fill="#f0fdf4" stroke="#34d399" stroke-width="3"/>
  <!-- Nucleus (top-left: ~220, 175) -->
  <circle cx="220" cy="175" r="78" fill="#ede9fe" stroke="#6d28d9" stroke-width="5"/>
  <circle cx="235" cy="165" r="24" fill="#c4b5fd" stroke="#5b21b6" stroke-width="3"/>
  <!-- Vacuole (center-bottom) -->
  <ellipse cx="430" cy="330" rx="145" ry="72" fill="#e0f2fe" stroke="#0284c7" stroke-width="4"/>
  <!-- Mitochondrion (top-right: ~565, 165) -->
  <g transform="translate(565, 165)">
    <ellipse cx="0" cy="0" rx="88" ry="44" fill="#fef3c7" stroke="#d97706" stroke-width="5"/>
    <path d="M-64 0 Q-44 -26 -24 0 T16 0 T56 0" fill="none" stroke="#b45309" stroke-width="4" stroke-linecap="round"/>
  </g>
  <!-- Chloroplast (bottom-left: ~190, 345) -->
  <g transform="translate(190, 345)">
    <ellipse cx="0" cy="0" rx="74" ry="40" fill="#dcfce7" stroke="#15803d" stroke-width="5"/>
    <rect x="-42" y="-14" width="22" height="28" rx="4" fill="#86efac" stroke="#166534" stroke-width="2"/>
    <rect x="-10" y="-16" width="22" height="32" rx="4" fill="#86efac" stroke="#166534" stroke-width="2"/>
    <rect x="22" y="-12" width="22" height="24" rx="4" fill="#86efac" stroke="#166534" stroke-width="2"/>
  </g>
</svg>`;
}

function makeImageLabelCellSvg(tag) {
  return `<!-- ${RUN_ID}-${tag} -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
  <rect width="800" height="500" fill="#f8fafc"/>
  <!-- Centered cell wall & membrane leaving wide outer margins for leader-line callouts -->
  <rect x="215" y="45" width="370" height="410" rx="44" fill="#ecfdf5" stroke="#059669" stroke-width="7"/>
  <rect x="232" y="62" width="336" height="376" rx="34" fill="#f0fdf4" stroke="#34d399" stroke-width="3"/>
  <!-- Nucleus (visible, center-top-left) -->
  <circle cx="325" cy="165" r="56" fill="#ede9fe" stroke="#6d28d9" stroke-width="5"/>
  <circle cx="338" cy="156" r="18" fill="#c4b5fd" stroke="#5b21b6" stroke-width="3"/>
  <!-- Mitochondrion (visible, center-top-right) -->
  <g transform="translate(490, 175)">
    <ellipse cx="0" cy="0" rx="58" ry="30" fill="#fef3c7" stroke="#d97706" stroke-width="5"/>
    <path d="M-40 0 Q-26 -18 -12 0 T16 0 T42 0" fill="none" stroke="#b45309" stroke-width="3.5" stroke-linecap="round"/>
  </g>
  <!-- Chloroplast (visible, center-bottom-left) -->
  <g transform="translate(310, 325)">
    <ellipse cx="0" cy="0" rx="58" ry="32" fill="#dcfce7" stroke="#15803d" stroke-width="5"/>
    <rect x="-32" y="-12" width="16" height="24" rx="3" fill="#86efac" stroke="#166534" stroke-width="2"/>
    <rect x="-8" y="-14" width="16" height="28" rx="3" fill="#86efac" stroke="#166534" stroke-width="2"/>
    <rect x="16" y="-10" width="16" height="20" rx="3" fill="#86efac" stroke="#166534" stroke-width="2"/>
  </g>
  <!-- Vacuole (visible, center-bottom-right) -->
  <ellipse cx="468" cy="345" rx="76" ry="52" fill="#e0f2fe" stroke="#0284c7" stroke-width="4"/>
  <!-- Textbook leader lines from organelles to dedicated outer label boxes -->
  <line x1="274" y1="142" x2="188" y2="105" stroke="#475569" stroke-width="2.5" stroke-linecap="round"/>
  <circle cx="274" cy="142" r="4.5" fill="#6d28d9"/>
  <line x1="542" y1="162" x2="612" y2="122" stroke="#475569" stroke-width="2.5" stroke-linecap="round"/>
  <circle cx="542" cy="162" r="4.5" fill="#d97706"/>
  <line x1="256" y1="334" x2="188" y2="365" stroke="#475569" stroke-width="2.5" stroke-linecap="round"/>
  <circle cx="256" cy="334" r="4.5" fill="#15803d"/>
</svg>`;
}

function makeDenseCellDiagramSvg(tag) {
  const palette = [
    ["#ede9fe", "#6d28d9"],
    ["#fef3c7", "#d97706"],
    ["#dcfce7", "#15803d"],
    ["#e0f2fe", "#0284c7"],
    ["#ffe4e6", "#be123c"],
    ["#f3e8ff", "#7e22ce"],
    ["#ccfbf1", "#0f766e"],
    ["#ffedd5", "#c2410c"],
    ["#e0e7ff", "#3730a3"],
    ["#fae8ff", "#a21caf"],
  ];
  const organelles = [];
  const leaders = [];
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      const idx = r * 5 + c;
      const [fill, stroke] = palette[idx];
      const cx = 148 + c * 151;
      const cy = r === 0 ? 205 : 315;
      const slotX = (0.025 + c * 0.194 + 0.084) * 900;
      const slotEdgeY = r === 0 ? 104 : 416;
      const dotY = r === 0 ? cy - 28 : cy + 28;
      organelles.push(
        `<ellipse cx="${cx}" cy="${cy}" rx="42" ry="26" fill="${fill}" stroke="${stroke}" stroke-width="3.5"/>`,
        `<circle cx="${cx}" cy="${cy}" r="10" fill="${stroke}" fill-opacity="0.22"/>`
      );
      leaders.push(
        `<line x1="${cx}" y1="${dotY}" x2="${Math.round(slotX)}" y2="${slotEdgeY}" stroke="#475569" stroke-width="2" stroke-linecap="round"/>`,
        `<circle cx="${cx}" cy="${dotY}" r="4" fill="${stroke}"/>`
      );
    }
  }
  return `<!-- ${RUN_ID}-${tag} -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 520" width="900" height="520">
  <rect width="900" height="520" fill="#f8fafc"/>
  <rect x="64" y="128" width="772" height="264" rx="34" fill="#ecfdf5" stroke="#059669" stroke-width="6"/>
  <rect x="80" y="144" width="740" height="232" rx="26" fill="#f0fdf4" stroke="#34d399" stroke-width="2.5"/>
  ${organelles.join("\n  ")}
  ${leaders.join("\n  ")}
</svg>`;
}

async function solveOpenAnswerTask(page, answerText, clickNext = true) {
  await page.waitForSelector("textarea.oa-answer-input:not([disabled])", { timeout: 10000 });
  await page.locator("textarea.oa-answer-input").fill(answerText);
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  if (clickNext) {
    await page.locator("#next-task-btn").click();
  }
}

async function completeOpenAnswerIteration(page, firstPassAnswers, { advance = true } = {}) {
  for (let step = 0; step < 8; step += 1) {
    await page.waitForFunction(
      () =>
        window.location.pathname.includes("/results") ||
        Boolean(document.querySelector("textarea.oa-answer-input:not([disabled]), #continue-btn")),
      { timeout: 15000 }
    );
    if (page.url().includes("/results")) {
      return;
    }
    const continueVisible = await page.locator("#continue-btn").isVisible().catch(() => false);
    if (continueVisible) {
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(250);
      if (advance) {
        await page.locator("#continue-btn").evaluate((el) => el.click());
        await page.waitForSelector("textarea.oa-answer-input:not([disabled])", { timeout: 15000 });
      }
      return;
    }
    const ans =
      step < firstPassAnswers.length
        ? firstPassAnswers[step]
        : "Выделяется кислород и осуществляется синтез белка.";
    await page.locator("textarea.oa-answer-input").fill(ans);
    await page.locator("#check-answer-btn").click();
    await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
    await page.locator("#next-task-btn").click();
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(250);
    if (page.url().includes("/results") && !(await page.locator("#continue-btn").isVisible().catch(() => false))) {
      return;
    }
  }
}

const authorAuth = await bootstrapHostedAuthSession(BASE_URL, `author3b_${RUN_ID.slice(-10)}`);
const studentAuth = await bootstrapHostedAuthSession(BASE_URL, `stud3b_${RUN_ID.slice(-10)}`);
registerRuntimeContext(BASE_URL, authorAuth);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();

const createdComplexes = [];
const sensorRuns = [];

async function captureElementCrop(selector, cropFilename, index = 0) {
  const loc = page.locator(selector).nth(index);
  if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) {
    await loc.screenshot({ path: path.join(CROPS_DIR, cropFilename) });
  }
}

async function captureScreen(screenId, filename, viewport = { width: 1280, height: 720 }, rootSelector = null, extraOptions = {}) {
  await page.setViewportSize(viewport);
  await page.waitForTimeout(250);
  const outPath = path.join(OUT_DIR, filename);
  await page.screenshot({ path: outPath });
  const opts = { ...(rootSelector ? { rootSelector } : {}), ...extraOptions };
  const sensorReport = await runWholeRootSensors(page, opts);
  sensorRuns.push({
    screenId,
    viewport: `${viewport.width}x${viewport.height}`,
    findings: (sensorReport.findings || []).map((f) => `${f.severity}:${f.id || f.code}`),
    rawFindings: sensorReport.findings || [],
  });
}

try {
  // ── 1. ImageLabelUI L1 (before & after) ──
  const slugIL1 = `${RUN_ID}_il1`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugIL1}_m`, `${slugIL1}_t`);
  registerRuntimeContext(BASE_URL, studentAuth);
  const il1Img = await uploadEditorSvg(`${slugIL1}_m`, `${slugIL1}_t`, "t1", "cell_il1.svg", makeImageLabelCellSvg("il1"));
  registerRuntimeContext(BASE_URL, authorAuth);
  await saveTask(`${slugIL1}_m`, `${slugIL1}_t`, "t1", {
    id: "t1",
    type: "image_labeling",
    meta: {
      task_schema_version: "1.2",
      name: "Строение растительной клетки",
      module: `${slugIL1}_m`,
      topic: `${slugIL1}_t`,
      id: "t1",
    },
    content: {
      prompt: "Сопоставьте названия органелл с выделенными областями на схеме растительной клетки.",
      image: il1Img.asset_url,
      image_url: il1Img.asset_url,
      image_asset_id: il1Img.asset_id,
      zones: [
        { id: "z_nuc", label: "Ядро", color: "#6366f1", rect: { x: 2.5, y: 12, width: 21, height: 15 } },
        { id: "z_mit", label: "Митохондрия", color: "#d97706", rect: { x: 76, y: 16, width: 21.5, height: 15 } },
        { id: "z_chl", label: "Хлоропласт", color: "#15803d", rect: { x: 2.5, y: 65, width: 21, height: 15 } },
      ],
    },
    settings: { difficulty: 1, allow_hints: false },
  });
  await createComplex(`${slugIL1}_c`, "[VG3B] ImageLabel L1", [`${slugIL1}_m/${slugIL1}_t/t1`]);
  createdComplexes.push(`${slugIL1}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugIL1}_c`);
  await page.waitForSelector("#player-main-image", { timeout: 10000 });
  await page.waitForFunction(() => {
    const img = document.getElementById("player-main-image");
    return img && img.complete && img.naturalWidth > 0;
  }, { timeout: 10000 });
  await captureScreen("imagelabel_l1_before", "vg_w3b_imagelabel_l1_before_720.png", { width: 1280, height: 720 });

  // Place 1 correct + 2 wrong via click-to-assign (card -> zone)
  const assignL1 = async (labelText, zoneId) => {
    await page.locator("#labels-pool > div", { hasText: labelText }).first().click();
    await page.locator(`[data-zone-id="${zoneId}"]`).first().click();
    await page.waitForTimeout(150);
  };
  await assignL1("Ядро", "z_nuc");
  await assignL1("Хлоропласт", "z_mit"); // wrong intentionally
  await assignL1("Митохондрия", "z_chl"); // wrong intentionally
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("imagelabel_l1_after", "vg_w3b_imagelabel_l1_after_720.png", { width: 1280, height: 720 });
  await captureElementCrop("#s1-action-bar", "crop_imagelabel_l1_footer.png");
  await captureScreen("imagelabel_l1_after", "vg_w3b_imagelabel_l1_after_800.png", { width: 1280, height: 800 });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugIL1}_c`);

  // ── 2. ImageLabelUI L2 (text input per zone, before & after) ──
  const slugIL2 = `${RUN_ID}_il2`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugIL2}_m`, `${slugIL2}_t`);
  registerRuntimeContext(BASE_URL, studentAuth);
  const il2Img = await uploadEditorSvg(`${slugIL2}_m`, `${slugIL2}_t`, "t1", "cell_il2.svg", makeImageLabelCellSvg("il2"));
  registerRuntimeContext(BASE_URL, authorAuth);
  await saveTask(`${slugIL2}_m`, `${slugIL2}_t`, "t1", {
    id: "t1",
    type: "image_labeling",
    meta: {
      task_schema_version: "1.2",
      name: "Строение растительной клетки",
      module: `${slugIL2}_m`,
      topic: `${slugIL2}_t`,
      id: "t1",
    },
    content: {
      prompt: "Введите названия органелл для каждой пронумерованной области на схеме.",
      image: il2Img.asset_url,
      image_url: il2Img.asset_url,
      image_asset_id: il2Img.asset_id,
      zones: [
        { id: "z_nuc", label: "Ядро", color: "#6366f1", rect: { x: 2.5, y: 12, width: 21, height: 15 } },
        { id: "z_mit", label: "Митохондрия", color: "#d97706", rect: { x: 76, y: 16, width: 21.5, height: 15 } },
        { id: "z_chl", label: "Хлоропласт", color: "#15803d", rect: { x: 2.5, y: 65, width: 21, height: 15 } },
      ],
    },
    settings: { difficulty: 2, allow_hints: false },
  });
  await createComplex(`${slugIL2}_c`, "[VG3B] ImageLabel L2", [`${slugIL2}_m/${slugIL2}_t/t1`], {
    iterations: 2,
    adaptive_difficulty: true,
  });
  createdComplexes.push(`${slugIL2}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugIL2}_c`, { start_iteration: 2 });
  await page.waitForSelector('input[data-zone-input-index]', { timeout: 10000 });
  await captureScreen("imagelabel_l2_before", "vg_w3b_imagelabel_l2_before_720.png", { width: 1280, height: 720 });
  const l2Inputs = page.locator('input[data-zone-input-index]');
  await l2Inputs.nth(0).fill("Ядро");
  await l2Inputs.nth(1).fill("Рибосома"); // wrong
  await l2Inputs.nth(2).fill("Хлоропласт");
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("imagelabel_l2_after", "vg_w3b_imagelabel_l2_after_720.png", { width: 1280, height: 720 }, null, { inputModality: "free_text" });
  await captureElementCrop('[data-zone-id="z_mit"]', "crop_imagelabel_l2_zone2.png");
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugIL2}_c`);

  // ── 3. ClickUI (point target task, before & after) ──
  const slugClick = `${RUN_ID}_clk`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugClick}_m`, `${slugClick}_t`);
  registerRuntimeContext(BASE_URL, studentAuth);
  const clkImg = await uploadEditorSvg(`${slugClick}_m`, `${slugClick}_t`, "t1", "cell_clk.svg", makeCellDiagramSvg("clk"));
  registerRuntimeContext(BASE_URL, authorAuth);
  await saveTask(`${slugClick}_m`, `${slugClick}_t`, "t1", {
    id: "t1",
    type: "click",
    meta: {
      task_schema_version: "1.2",
      name: "Найдите митохондрию на схеме клетки",
      module: `${slugClick}_m`,
      topic: `${slugClick}_t`,
      id: "t1",
    },
    content: {
      prompt: "Отметьте на схеме растительной клетки расположение митохондрии.",
      image: clkImg.asset_url,
      image_url: clkImg.asset_url,
      image_asset_id: clkImg.asset_id,
      annotations: [
        { id: "pt_mit", type: "point", point: [565, 165], x: 565, y: 165, tolerance_px: 65, label: "Митохондрия" },
      ],
    },
    settings: { difficulty: 1, allow_hints: false, tolerance_radius: 65 },
  });
  await createComplex(`${slugClick}_c`, "[VG3B] Click Point", [`${slugClick}_m/${slugClick}_t/t1`]);
  createdComplexes.push(`${slugClick}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugClick}_c`);
  await page.waitForSelector("#task-content img, #task-content canvas", { timeout: 10000 });
  await page.waitForTimeout(500);
  await captureScreen("click_ui_before", "vg_w3b_click_before_720.png", { width: 1280, height: 720 });

  // Click near the nucleus (intentionally off-target so review shows both user marker and reference target!)
  const clickTargetEl = page.locator("#task-content img, #task-content canvas").first();
  const clickBox = await clickTargetEl.boundingBox();
  if (clickBox) {
    await page.mouse.click(clickBox.x + clickBox.width * 0.28, clickBox.y + clickBox.height * 0.35);
    await page.waitForTimeout(250);
  }
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("click_ui_after", "vg_w3b_click_after_720.png", { width: 1280, height: 720 });
  await captureScreen("click_ui_after", "vg_w3b_click_after_800.png", { width: 1280, height: 800 });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugClick}_c`);

  // ── 4. Draw task (routed through ClickUI or DrawUI, before & after) ──
  const slugDraw = `${RUN_ID}_drw`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugDraw}_m`, `${slugDraw}_t`);
  registerRuntimeContext(BASE_URL, studentAuth);
  const drwImg = await uploadEditorSvg(`${slugDraw}_m`, `${slugDraw}_t`, "t1", "cell_drw.svg", makeCellDiagramSvg("drw"));
  registerRuntimeContext(BASE_URL, authorAuth);
  await saveTask(`${slugDraw}_m`, `${slugDraw}_t`, "t1", {
    id: "t1",
    type: "draw",
    meta: {
      task_schema_version: "1.2",
      name: "Обведите ядро клетки",
      module: `${slugDraw}_m`,
      topic: `${slugDraw}_t`,
      id: "t1",
    },
    content: {
      prompt: "Обведите контур ядра на схеме растительной клетки.",
      image: drwImg.asset_url,
      image_url: drwImg.asset_url,
      image_asset_id: drwImg.asset_id,
      regions: [
        {
          id: "reg_nuc",
          label: "Ядро",
          points: [
            [150, 120],
            [290, 120],
            [290, 240],
            [150, 240],
          ],
        },
      ],
    },
    settings: { difficulty: 1, allow_hints: false },
  });
  await createComplex(`${slugDraw}_c`, "[VG3B] Draw Polygon", [`${slugDraw}_m/${slugDraw}_t/t1`]);
  createdComplexes.push(`${slugDraw}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugDraw}_c`);
  await page.waitForSelector("#task-content img, #task-content canvas", { timeout: 10000 });
  await page.waitForTimeout(500);
  await captureScreen("draw_ui_before", "vg_w3b_draw_before_720.png", { width: 1280, height: 720 });

  // Draw a polygon around nucleus area via drag/clicks
  const drawTarget = page.locator("#task-content img, #task-content canvas").first();
  const drawBox = await drawTarget.boundingBox();
  if (drawBox) {
    const x1 = drawBox.x + drawBox.width * 0.22;
    const y1 = drawBox.y + drawBox.height * 0.25;
    const x2 = drawBox.x + drawBox.width * 0.36;
    const y2 = drawBox.y + drawBox.height * 0.48;
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x2, y1, { steps: 6 });
    await page.mouse.move(x2, y2, { steps: 6 });
    await page.mouse.move(x1, y2, { steps: 6 });
    await page.mouse.move(x1, y1, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
  }
  const checkEnabled = await page.locator("#check-answer-btn").isEnabled().catch(() => false);
  if (checkEnabled) {
    await page.locator("#check-answer-btn").click();
    await page.waitForTimeout(900);
    await captureScreen("draw_ui_after", "vg_w3b_draw_after_720.png", { width: 1280, height: 720 });
  }
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugDraw}_c`);

  // ── 5. S3 Final Session Results screen (2-task complex: 1 passed, 1 failed) ──
  const slugS3 = `${RUN_ID}_s3`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugS3}_m`, `${slugS3}_t`);
  await saveTask(`${slugS3}_m`, `${slugS3}_t`, "t1", {
    id: "t1",
    type: "open_answer",
    meta: { task_schema_version: "1.2", name: "Световая фаза фотосинтеза", module: `${slugS3}_m`, topic: `${slugS3}_t`, id: "t1" },
    content: {
      question: "Какой газ выделяется при фотолизе воды в световой фазе фотосинтеза?",
      keywords: ["кислород"],
      reference_answer: "При фотолизе воды выделяется кислород.",
    },
    settings: { difficulty: 1 },
  });
  await saveTask(`${slugS3}_m`, `${slugS3}_t`, "t2", {
    id: "t2",
    type: "open_answer",
    meta: { task_schema_version: "1.2", name: "Роль рибосом", module: `${slugS3}_m`, topic: `${slugS3}_t`, id: "t2" },
    content: {
      question: "Какую функцию выполняют рибосомы в клетке?",
      keywords: ["синтез белка"],
      reference_answer: "Рибосомы осуществляют синтез белка (трансляцию).",
    },
    settings: { difficulty: 1 },
  });
  await createComplex(`${slugS3}_c`, "Биология клетки — контрольный блок", [
    `${slugS3}_m/${slugS3}_t/t1`,
    `${slugS3}_m/${slugS3}_t/t2`,
  ], { iterations: 1, adaptive_difficulty: false, smart_retry: false });
  createdComplexes.push(`${slugS3}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  const s3SessionId = await startComplex(page, `${slugS3}_c`);
  // Pass task 1
  await page.waitForSelector("textarea.oa-answer-input", { timeout: 10000 });
  await page.locator("textarea.oa-answer-input").fill("Выделяется кислород.");
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.locator("#next-task-btn").click();
  // Fail task 2 so S3 shows both accuracy + problem_tasks block!
  await page.waitForSelector("textarea.oa-answer-input", { timeout: 10000 });
  await page.locator("textarea.oa-answer-input").fill("Хранят ДНК.");
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  // Navigate to S3 final results
  await page.goto(`${BASE_URL}/session/${encodeURIComponent(s3SessionId)}/results`);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
  await captureScreen("s3_results", "vg_w3b_s3_results_720.png", { width: 1280, height: 720 }, "main");
  await captureScreen("s3_results", "vg_w3b_s3_results_800.png", { width: 1280, height: 800 }, "main");
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugS3}_c`);

  // ── 6. ImageLabelUI L1 Dense 10-zone scrollable pool (1280x720) ──
  const slugILDense = `${RUN_ID}_ild`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugILDense}_m`, `${slugILDense}_t`);
  registerRuntimeContext(BASE_URL, studentAuth);
  const ilDenseImg = await uploadEditorSvg(
    `${slugILDense}_m`,
    `${slugILDense}_t`,
    "t1",
    "cell_dense.svg",
    makeDenseCellDiagramSvg("ildense")
  );
  registerRuntimeContext(BASE_URL, authorAuth);
  const denseZoneDefs = [
    { id: "z1", label: "Эндоплазматическая сеть", color: "#6d28d9" },
    { id: "z2", label: "Комплекс Гольджи", color: "#d97706" },
    { id: "z3", label: "Плазматическая мембрана", color: "#15803d" },
    { id: "z4", label: "Хлоропласт (тилакоиды)", color: "#0284c7" },
    { id: "z5", label: "Центральная вакуоль", color: "#be123c" },
    { id: "z6", label: "Митохондрия (кристы)", color: "#7e22ce" },
    { id: "z7", label: "Клеточная стенка", color: "#0f766e" },
    { id: "z8", label: "Ядерная оболочка", color: "#c2410c" },
    { id: "z9", label: "Ядрышко", color: "#3730a3" },
    { id: "z10", label: "Рибосомы 80S", color: "#a21caf" },
  ].map((z, idx) => {
    const r = Math.floor(idx / 5);
    const c = idx % 5;
    return {
      ...z,
      rect: {
        x: 2.5 + c * 19.4,
        y: r === 0 ? 4 : 80.5,
        width: 16.8,
        height: 15,
      },
    };
  });
  await saveTask(`${slugILDense}_m`, `${slugILDense}_t`, "t1", {
    id: "t1",
    type: "image_labeling",
    meta: {
      task_schema_version: "1.2",
      name: "Органеллы растительной клетки",
      module: `${slugILDense}_m`,
      topic: `${slugILDense}_t`,
      id: "t1",
    },
    content: {
      prompt: "Сопоставьте все 10 структур клетки с их областями на схеме.",
      image: ilDenseImg.asset_url,
      image_url: ilDenseImg.asset_url,
      image_asset_id: ilDenseImg.asset_id,
      zones: denseZoneDefs,
    },
    settings: { difficulty: 1, allow_hints: false },
  });
  await createComplex(`${slugILDense}_c`, "[VG3B] ImageLabel 10 Zones", [`${slugILDense}_m/${slugILDense}_t/t1`]);
  createdComplexes.push(`${slugILDense}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugILDense}_c`);
  await page.waitForSelector("#player-main-image", { timeout: 10000 });
  await page.waitForFunction(() => {
    const img = document.getElementById("player-main-image");
    return img && img.complete && img.naturalWidth > 0;
  }, { timeout: 10000 });
  await captureScreen("imagelabel_l1_dense_before", "vg_w3b_imagelabel_l1_dense_before_720.png", {
    width: 1280,
    height: 720,
  });

  // Assign first 8 zones accurately and swap the last 2 intentionally so check reveals long review list too
  for (let i = 0; i < 8; i += 1) {
    await assignL1(denseZoneDefs[i].label, denseZoneDefs[i].id);
  }
  await assignL1(denseZoneDefs[9].label, denseZoneDefs[8].id);
  await assignL1(denseZoneDefs[8].label, denseZoneDefs[9].id);
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("imagelabel_l1_dense_after", "vg_w3b_imagelabel_l1_dense_after_720.png", {
    width: 1280,
    height: 720,
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugILDense}_c`);

  // ── 7. ClickUI L2 (Click + Text Labels, before & after) ──
  const slugClickL2 = `${RUN_ID}_clk2`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugClickL2}_m`, `${slugClickL2}_t`);
  registerRuntimeContext(BASE_URL, studentAuth);
  const clk2Img = await uploadEditorSvg(`${slugClickL2}_m`, `${slugClickL2}_t`, "t1", "cell_clk2.svg", makeCellDiagramSvg("clk2"));
  registerRuntimeContext(BASE_URL, authorAuth);
  await saveTask(`${slugClickL2}_m`, `${slugClickL2}_t`, "t1", {
    id: "t1",
    type: "click",
    meta: {
      task_schema_version: "1.2",
      name: "Органеллы растительной клетки",
      module: `${slugClickL2}_m`,
      topic: `${slugClickL2}_t`,
      id: "t1",
    },
    content: {
      prompt: "Отметьте ядро и митохондрию и подпишите их названия.",
      image: clk2Img.asset_url,
      image_url: clk2Img.asset_url,
      image_asset_id: clk2Img.asset_id,
      annotations: [
        { id: "pt_nuc", type: "point", point: [220, 175], x: 220, y: 175, tolerance_px: 70, label: "Ядро" },
        { id: "pt_mit", type: "point", point: [565, 165], x: 565, y: 165, tolerance_px: 70, label: "Митохондрия" },
      ],
    },
    settings: { difficulty: 1, allow_hints: false, tolerance_radius: 70 },
  });
  await createComplex(`${slugClickL2}_c`, "[VG3B] Click L2 Labels", [`${slugClickL2}_m/${slugClickL2}_t/t1`], {
    max_iterations: 2,
    adaptive_difficulty: true,
  });
  createdComplexes.push(`${slugClickL2}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugClickL2}_c`, { start_iteration: 2 });
  await page.waitForSelector("#task-content img", { timeout: 10000 });
  await page.waitForFunction(() => {
    const img = document.querySelector("#task-content img");
    return img && img.complete && img.naturalWidth > 0;
  }, { timeout: 10000 });
  await page.waitForTimeout(400);
  const clk2Box = await page.locator("#task-content img").first().boundingBox();
  if (clk2Box) {
    await page.mouse.click(clk2Box.x + clk2Box.width * 0.275, clk2Box.y + clk2Box.height * 0.35);
    await page.waitForTimeout(200);
    await page.mouse.click(clk2Box.x + clk2Box.width * 0.706, clk2Box.y + clk2Box.height * 0.33);
    await page.waitForTimeout(250);
  }
  await page.waitForSelector('[data-clickui="labels-section"] input[type="text"]', { timeout: 10000 });
  const clk2Inputs = page.locator('[data-clickui="labels-section"] input[type="text"]');
  await clk2Inputs.nth(0).fill("Ядро");
  await clk2Inputs.nth(1).fill("Рибосома"); // wrong name on purpose to audit diff card
  await captureScreen("click_ui_l2_before", "vg_w3b_click_l2_before_720.png", { width: 1280, height: 720 });
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("click_ui_l2_after", "vg_w3b_click_l2_after_720.png", { width: 1280, height: 720 });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugClickL2}_c`);

  // ── 8. ClickUI L3 (Outline Polygon + Text Labels, before & after) ──
  const slugClickL3 = `${RUN_ID}_clk3`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugClickL3}_m`, `${slugClickL3}_t`);
  registerRuntimeContext(BASE_URL, studentAuth);
  const clk3Img = await uploadEditorSvg(`${slugClickL3}_m`, `${slugClickL3}_t`, "t1", "cell_clk3.svg", makeCellDiagramSvg("clk3"));
  registerRuntimeContext(BASE_URL, authorAuth);
  await saveTask(`${slugClickL3}_m`, `${slugClickL3}_t`, "t1", {
    id: "t1",
    type: "click",
    meta: {
      task_schema_version: "1.2",
      name: "Строение растительной клетки",
      module: `${slugClickL3}_m`,
      topic: `${slugClickL3}_t`,
      id: "t1",
    },
    content: {
      prompt: "Обведите выделенную органеллу на схеме и подпишите её название.",
      image: clk3Img.asset_url,
      image_url: clk3Img.asset_url,
      image_asset_id: clk3Img.asset_id,
      annotations: [
        {
          id: "poly_nuc",
          type: "polygon",
          label: "Ядро",
          points: [
            [150, 120],
            [290, 120],
            [290, 240],
            [150, 240],
          ],
        },
      ],
    },
    settings: { difficulty: 1, allow_hints: false },
  });
  await createComplex(`${slugClickL3}_c`, "[VG3B] Click L3 Outline", [`${slugClickL3}_m/${slugClickL3}_t/t1`], {
    max_iterations: 3,
    adaptive_difficulty: true,
  });
  createdComplexes.push(`${slugClickL3}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugClickL3}_c`, { start_iteration: 3 });
  await page.waitForSelector("#task-content img", { timeout: 10000 });
  await page.waitForFunction(() => {
    const img = document.querySelector("#task-content img");
    return img && img.complete && img.naturalWidth > 0;
  }, { timeout: 10000 });
  await page.waitForTimeout(450);
  await captureScreen("click_ui_l3_before", "vg_w3b_click_l3_before_720.png", { width: 1280, height: 720 });
  const clk3Box = await page.locator("#task-content img").first().boundingBox();
  if (clk3Box) {
    const x1 = clk3Box.x + clk3Box.width * 0.20;
    const y1 = clk3Box.y + clk3Box.height * 0.24;
    const x2 = clk3Box.x + clk3Box.width * 0.36;
    const y2 = clk3Box.y + clk3Box.height * 0.48;
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x2, y1, { steps: 6 });
    await page.mouse.move(x2, y2, { steps: 6 });
    await page.mouse.move(x1, y2, { steps: 6 });
    await page.mouse.move(x1, y1, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(250);
  }
  await page.waitForSelector('[data-clickui="labels-section"] input[type="text"]', { timeout: 10000 });
  await page.locator('[data-clickui="labels-section"] input[type="text"]').first().fill("Ядро");
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("click_ui_l3_after", "vg_w3b_click_l3_after_720.png", { width: 1280, height: 720 });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugClickL3}_c`);

  // ── 9. DrawUI L2 (Draw Contour + Text Labels, before & after) ──
  const slugDrawL2 = `${RUN_ID}_drw2`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugDrawL2}_m`, `${slugDrawL2}_t`);
  registerRuntimeContext(BASE_URL, studentAuth);
  const drw2Img = await uploadEditorSvg(`${slugDrawL2}_m`, `${slugDrawL2}_t`, "t1", "cell_drw2.svg", makeCellDiagramSvg("drw2"));
  registerRuntimeContext(BASE_URL, authorAuth);
  await saveTask(`${slugDrawL2}_m`, `${slugDrawL2}_t`, "t1", {
    id: "t1",
    type: "draw",
    meta: {
      task_schema_version: "1.2",
      name: "Строение растительной клетки",
      module: `${slugDrawL2}_m`,
      topic: `${slugDrawL2}_t`,
      id: "t1",
    },
    content: {
      prompt: "Обведите выделенную органеллу на схеме и подпишите её название.",
      image: drw2Img.asset_url,
      image_url: drw2Img.asset_url,
      image_asset_id: drw2Img.asset_id,
      regions: [
        {
          id: "reg_nuc",
          label: "Ядро",
          points: [
            [150, 120],
            [290, 120],
            [290, 240],
            [150, 240],
          ],
        },
      ],
    },
    settings: { difficulty: 1, allow_hints: false },
  });
  await createComplex(`${slugDrawL2}_c`, "[VG3B] Draw L2 Labels", [`${slugDrawL2}_m/${slugDrawL2}_t/t1`], {
    max_iterations: 2,
    adaptive_difficulty: true,
  });
  createdComplexes.push(`${slugDrawL2}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugDrawL2}_c`, { start_iteration: 2 });
  await page.waitForSelector("#task-content img", { timeout: 10000 });
  await page.waitForFunction(() => {
    const img = document.querySelector("#task-content img");
    return img && img.complete && img.naturalWidth > 0;
  }, { timeout: 10000 });
  await page.waitForTimeout(450);
  const drw2Box = await page.locator("#task-content img").first().boundingBox();
  if (drw2Box) {
    const x1 = drw2Box.x + drw2Box.width * 0.20;
    const y1 = drw2Box.y + drw2Box.height * 0.24;
    const x2 = drw2Box.x + drw2Box.width * 0.36;
    const y2 = drw2Box.y + drw2Box.height * 0.48;
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x2, y1, { steps: 6 });
    await page.mouse.move(x2, y2, { steps: 6 });
    await page.mouse.move(x1, y2, { steps: 6 });
    await page.mouse.move(x1, y1, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(250);
  }
  await page.waitForSelector('[data-clickui="labels-section"] input[type="text"]', { timeout: 10000 });
  await page.locator('[data-clickui="labels-section"] input[type="text"]').first().fill("Ядро");
  await captureScreen("draw_ui_l2_before", "vg_w3b_draw_l2_before_720.png", { width: 1280, height: 720 });
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("draw_ui_l2_after", "vg_w3b_draw_l2_after_720.png", { width: 1280, height: 720 });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugDrawL2}_c`);

  // ── 10. S3 3-Iteration Progression (0% -> 50% -> 100%) ──
  const slugS3Iter3 = `${RUN_ID}_s3i3`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await createComplex(`${slugS3Iter3}_c`, "Биология клетки — динамика 3 итераций", [
    `${slugS3}_m/${slugS3}_t/t1`,
    `${slugS3}_m/${slugS3}_t/t2`,
  ], { max_iterations: 3, adaptive_difficulty: false, smart_retry: false });
  createdComplexes.push(`${slugS3Iter3}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  const s3Iter3SessionId = await startComplex(page, `${slugS3Iter3}_c`);
  // Iteration 1: fail first two, pass any smart retries -> <100%
  await completeOpenAnswerIteration(page, ["Выделяется азот.", "Хранят ДНК."], { advance: true });
  // Iteration 2: pass 1st, fail 2nd, pass any smart retry -> partial %
  await completeOpenAnswerIteration(page, ["Выделяется кислород.", "Хранят ДНК."], { advance: true });
  // Iteration 3: pass both cleanly -> 100%
  await completeOpenAnswerIteration(page, ["Выделяется кислород.", "Осуществляют синтез белка."], { advance: false });
  await page.goto(`${BASE_URL}/session/${encodeURIComponent(s3Iter3SessionId)}/results`);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
  await captureScreen("s3_results_3iter", "vg_w3b_s3_results_3iter_720.png", { width: 1280, height: 720 }, "main");
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugS3Iter3}_c`);

  // ── 11. S3 100% Perfect Run (0 errors, empty Problem Tasks panel) ──
  const slugS3Perf = `${RUN_ID}_s3pf`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await createComplex(`${slugS3Perf}_c`, "Биология клетки — без ошибок", [
    `${slugS3}_m/${slugS3}_t/t1`,
    `${slugS3}_m/${slugS3}_t/t2`,
  ], { max_iterations: 1, adaptive_difficulty: false, smart_retry: false });
  createdComplexes.push(`${slugS3Perf}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  const s3PerfSessionId = await startComplex(page, `${slugS3Perf}_c`);
  await solveOpenAnswerTask(page, "Выделяется кислород.", true);
  await solveOpenAnswerTask(page, "Осуществляют синтез белка.", false);
  await page.goto(`${BASE_URL}/session/${encodeURIComponent(s3PerfSessionId)}/results`);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
  await captureScreen("s3_results_perfect", "vg_w3b_s3_results_perfect_720.png", { width: 1280, height: 720 }, "main");
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugS3Perf}_c`);
} finally {
  registerRuntimeContext(BASE_URL, authorAuth);
  for (const cid of createdComplexes) {
    await deleteComplexSafe(cid);
  }
  await browser.close();
}

const summary = {
  outDir: OUT_DIR,
  totalScreens: sensorRuns.length,
  findingsByScreen: sensorRuns.map(({ screenId, viewport, findings }) => ({
    screenId,
    viewport,
    findings,
  })),
};
fs.writeFileSync(path.join(OUT_DIR, "wave3b_sensors.json"), JSON.stringify(sensorRuns, null, 2), "utf8");
console.log(JSON.stringify(summary, null, 2));
