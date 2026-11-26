/**
 * Visual Gate Audit Script for SequenceUI Hierarchy & 2D Table modes:
 * - Tree L1 (3 tiers, 6 nodes): before, after (with error diff), reference view (800p)
 * - 2D Table L1 (`column_title`, 2 columns x 3 criteria, 6 nodes): before, after 720, after 800
 * - Difficulty L2 (editable tier labels on the left): before & after 720
 * - Difficulty L3 (blind fill-in node slot inputs): before & after 720
 * - Large scheme (5 tiers, 13 nodes): accordion, zoom slider, minimap (720 & 800)
 *
 * Usage:
 *   node tests/visual_gate/audit_hierarchy_screens.mjs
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
const { makeRunId, waitForPageStable } = await import(
  pathToFileURL(path.join(REPO_ROOT, "tests/complex_audit/helpers/base.mjs")).href
);
const { bootstrapHostedAuthSession, ensureHostedBrowserAuth, registerRuntimeContext } = await import(
  pathToFileURL(path.join(REPO_ROOT, "tests/complex_audit/helpers/runtime_context.mjs")).href
);
const { fetchJson, assertApiOk } = await import(
  pathToFileURL(path.join(REPO_ROOT, "tests/complex_audit/helpers/data_seed.mjs")).href
);

const RUN_ID = makeRunId("vghier");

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
      description: "Visual gate SequenceUI hierarchy complex",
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

async function startComplex(page, complexId, studentAuth, startOptions = {}) {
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
  await page.waitForSelector(".seqh-shell", { timeout: 15000 });
  await page.waitForTimeout(250);
  return sessionId;
}

async function deleteComplexSafe(complexId) {
  if (!complexId) return;
  try {
    await fetchJson(BASE_URL, `/api/complexes/${encodeURIComponent(complexId)}`, { method: "DELETE" });
  } catch (_) {}
}

/**
 * Place card with exact label into target node's empty slot via real UI clicks.
 */
async function placeCardIntoNode(page, elementLabel, nodeId, slotIndex = 0) {
  let card = page.locator('[data-sequenceui="available-item"]', { hasText: elementLabel }).first();
  if ((await card.count()) === 0 || !(await card.isVisible().catch(() => false))) {
    const tabCount = await page.locator(".seqh-tab").count();
    for (let t = 0; t < tabCount; t += 1) {
      await page.locator(".seqh-tab").nth(t).click();
      await page.waitForTimeout(100);
      if ((await card.count()) > 0 && (await card.isVisible().catch(() => false))) break;
    }
  }
  await card.scrollIntoViewIfNeeded();
  await card.click();
  await page.waitForTimeout(80);
  const targetSlot = page.locator(`.seqh-node[data-node-id="${nodeId}"] .seqh-slot--empty`).nth(slotIndex);
  await targetSlot.scrollIntoViewIfNeeded();
  await targetSlot.click();
  await page.waitForTimeout(120);
}

const authorAuth = await bootstrapHostedAuthSession(BASE_URL, `authorh_${RUN_ID.slice(-9)}`);
const studentAuth = await bootstrapHostedAuthSession(BASE_URL, `studh_${RUN_ID.slice(-9)}`);
registerRuntimeContext(BASE_URL, authorAuth);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();

const createdComplexes = [];
const sensorRuns = [];
const modePoolState = {};

async function captureElementCrop(selector, cropFilename, index = 0) {
  const loc = page.locator(selector).nth(index);
  if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) {
    await loc.screenshot({ path: path.join(CROPS_DIR, cropFilename) });
  }
}

async function captureScreen(screenId, filename, viewport = { width: 1280, height: 720 }, sensorOptions = {}) {
  await page.setViewportSize(viewport);
  await page.mouse.move(8, 8).catch(() => {});
  await page.waitForTimeout(300);
  const outPath = path.join(OUT_DIR, filename);
  await page.screenshot({ path: outPath });
  const sensorReport = await runWholeRootSensors(page, sensorOptions);
  sensorRuns.push({
    screenId,
    viewport: `${viewport.width}x${viewport.height}`,
    filename,
    findings: (sensorReport.findings || []).map((f) => `${f.severity}:${f.id || f.code}`),
    rawFindings: sensorReport.findings || [],
  });
  return sensorRuns[sensorRuns.length - 1];
}

try {
  // ── Scenario 1: Classic Tree L1 (3 tiers, 6 nodes) ──
  const slugTree = `${RUN_ID}_tree`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugTree}_m`, `${slugTree}_t`);
  await saveTask(`${slugTree}_m`, `${slugTree}_t`, "t1", {
    id: "t1",
    type: "sequence_assembly",
    meta: {
      task_schema_version: "1.2",
      name: "Классификация тканей животных",
      module: `${slugTree}_m`,
      topic: `${slugTree}_t`,
      id: "t1",
    },
    content: {
      prompt: "Соберите иерархическую схему типов тканей организма и их основных подтипов",
      display_mode: "hierarchy",
      color_differentiation: true,
      elements: [
        { id: "e_root", text: "Ткани многоклеточного организма" },
        { id: "e_ep", text: "Эпителиальная ткань" },
        { id: "e_conn", text: "Соединительная ткань" },
        { id: "e_ep_cov", text: "Покровный эпителий" },
        { id: "e_ep_gl", text: "Железистый эпителий" },
        { id: "e_bone", text: "Костная и хрящевая ткань" },
      ],
      levels: [
        { level_id: "lvl_1", label: "Исходный уровень", blocks: ["e_root"] },
        { level_id: "lvl_2", label: "Основные группы", blocks: ["e_ep", "e_conn"] },
        { level_id: "lvl_3", label: "Подтипы тканей", blocks: ["e_ep_cov", "e_ep_gl", "e_bone"] },
      ],
      nodes: [
        { node_id: "n_root", level_id: "lvl_1", parent_id: null, slots: ["e_root"], blocks: ["e_root"] },
        { node_id: "n_ep", level_id: "lvl_2", parent_id: "n_root", slots: ["e_ep"], blocks: ["e_ep"] },
        { node_id: "n_conn", level_id: "lvl_2", parent_id: "n_root", slots: ["e_conn"], blocks: ["e_conn"] },
        { node_id: "n_ep_cov", level_id: "lvl_3", parent_id: "n_ep", slots: ["e_ep_cov"], blocks: ["e_ep_cov"] },
        { node_id: "n_ep_gl", level_id: "lvl_3", parent_id: "n_ep", slots: ["e_ep_gl"], blocks: ["e_ep_gl"] },
        { node_id: "n_bone", level_id: "lvl_3", parent_id: "n_conn", slots: ["e_bone"], blocks: ["e_bone"] },
      ],
      settings: {
        difficulty: 1,
        display_mode: "hierarchy",
        color_differentiation: true,
        shuffle_elements: false,
        level_order_matters: false,
        sequence_within_level_matters: false,
      },
    },
    settings: {
      difficulty: 1,
      display_mode: "hierarchy",
      color_differentiation: true,
      shuffle_elements: false,
      level_order_matters: false,
      sequence_within_level_matters: false,
    },
  });
  await createComplex(`${slugTree}_c`, "[VG-H] Tree L1", [`${slugTree}_m/${slugTree}_t/t1`]);
  createdComplexes.push(`${slugTree}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugTree}_c`, studentAuth);
  modePoolState.tree = await page.evaluate(() => ({
    poolTabsVisible: Array.from(document.querySelectorAll(".seqh-tab")).some(
      (el) => el.offsetParent !== null && window.getComputedStyle(el).display !== "none"
    ),
    totalCards: 6,
    totalLevels: 3,
  }));
  await captureScreen("hier_tree_l1_before", "vg_w3b_hier_tree_l1_before_720.png", { width: 1280, height: 720 });

  // Place cards with an intentional error in tier 3 (swap Железистый эпителий and Костная и хрящевая ткань)
  await placeCardIntoNode(page, "Ткани многоклеточного организма", "n_root");
  await placeCardIntoNode(page, "Эпителиальная ткань", "n_ep");
  await placeCardIntoNode(page, "Соединительная ткань", "n_conn");
  await placeCardIntoNode(page, "Покровный эпителий", "n_ep_cov");
  await placeCardIntoNode(page, "Костная и хрящевая ткань", "n_ep_gl");
  await placeCardIntoNode(page, "Железистый эпителий", "n_bone");

  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("hier_tree_l1_after_720", "vg_w3b_hier_tree_l1_after_720.png", { width: 1280, height: 720 });
  await captureScreen("hier_tree_l1_after_800", "vg_w3b_hier_tree_l1_after_800.png", { width: 1280, height: 800 });

  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugTree}_c`);

  // ── Scenario 2: 2D Comparison Table with `column_title` (2 columns x 3 rows) ──
  const slugTable = `${RUN_ID}_tbl`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugTable}_m`, `${slugTable}_t`);
  await saveTask(`${slugTable}_m`, `${slugTable}_t`, "t1", {
    id: "t1",
    type: "sequence_assembly",
    meta: {
      task_schema_version: "1.2",
      name: "Сравнение митоза и мейоза",
      module: `${slugTable}_m`,
      topic: `${slugTable}_t`,
      id: "t1",
    },
    content: {
      prompt: "Заполните сравнительную таблицу характеристик митоза и мейоза",
      display_mode: "hierarchy",
      color_differentiation: true,
      elements: [
        { id: "m1", text: "Одно деление ядра и цитоплазмы" },
        { id: "m2", text: "Две диплоидные дочерние клетки (2n)" },
        { id: "m3", text: "Конъюгация и кроссинговер отсутствуют" },
        { id: "z1", text: "Два последовательных деления" },
        { id: "z2", text: "Четыре гаплоидные клетки (n)" },
        { id: "z3", text: "Кроссинговер в профазе I" },
      ],
      levels: [
        { level_id: "crit_div", label: "Число делений", blocks: ["m1", "z1"] },
        { level_id: "crit_res", label: "Итог деления", blocks: ["m2", "z2"] },
        { level_id: "crit_rec", label: "Рекомбинация", blocks: ["m3", "z3"] },
      ],
      nodes: [
        { node_id: "mit_1", level_id: "crit_div", parent_id: null, column_title: "Митоз", slots: ["m1"], blocks: ["m1"] },
        { node_id: "mit_2", level_id: "crit_res", parent_id: "mit_1", column_title: "Митоз", slots: ["m2"], blocks: ["m2"] },
        { node_id: "mit_3", level_id: "crit_rec", parent_id: "mit_2", column_title: "Митоз", slots: ["m3"], blocks: ["m3"] },
        { node_id: "mei_1", level_id: "crit_div", parent_id: null, column_title: "Мейоз", slots: ["z1"], blocks: ["z1"] },
        { node_id: "mei_2", level_id: "crit_res", parent_id: "mei_1", column_title: "Мейоз", slots: ["z2"], blocks: ["z2"] },
        { node_id: "mei_3", level_id: "crit_rec", parent_id: "mei_2", column_title: "Мейоз", slots: ["z3"], blocks: ["z3"] },
      ],
      settings: {
        difficulty: 1,
        display_mode: "hierarchy",
        color_differentiation: true,
        shuffle_elements: false,
        level_order_matters: false,
        sequence_within_level_matters: false,
      },
    },
    settings: {
      difficulty: 1,
      display_mode: "hierarchy",
      color_differentiation: true,
      shuffle_elements: false,
      level_order_matters: false,
      sequence_within_level_matters: false,
    },
  });
  await createComplex(`${slugTable}_c`, "[VG-H] 2D Table", [`${slugTable}_m/${slugTable}_t/t1`]);
  createdComplexes.push(`${slugTable}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugTable}_c`, studentAuth);
  modePoolState.table = await page.evaluate(() => ({
    poolTabsVisible: Array.from(document.querySelectorAll(".seqh-tab")).some(
      (el) => el.offsetParent !== null && window.getComputedStyle(el).display !== "none"
    ),
    totalCards: 6,
    totalLevels: 3,
  }));
  const tableBeforeRec = await captureScreen("hier_table_before", "vg_w3b_hier_table_before_720.png", { width: 1280, height: 720 });
  if (
    modePoolState.tree &&
    modePoolState.table.totalCards < 7 &&
    modePoolState.table.totalLevels < 5 &&
    modePoolState.tree.poolTabsVisible !== modePoolState.table.poolTabsVisible
  ) {
    const f = {
      id: "sensor:cross_mode_pool_tabs_mismatch",
      sensor: "cross_mode_consistency",
      severity: "Major",
      zone: "available_pool_tabs",
      message: `Cross-mode pool grouping mismatch for ${modePoolState.table.totalCards} cards/${modePoolState.table.totalLevels} levels: tree.poolTabsVisible=${modePoolState.tree.poolTabsVisible} vs table.poolTabsVisible=${modePoolState.table.poolTabsVisible}.`,
    };
    tableBeforeRec.findings.push(`${f.severity}:${f.id}`);
    tableBeforeRec.rawFindings.push(f);
  }

  // Place 4 correctly and swap the bottom row between columns
  await placeCardIntoNode(page, "Одно деление ядра и цитоплазмы", "mit_1");
  await placeCardIntoNode(page, "Два последовательных деления", "mei_1");
  await placeCardIntoNode(page, "Две диплоидные дочерние клетки (2n)", "mit_2");
  await placeCardIntoNode(page, "Четыре гаплоидные клетки (n)", "mei_2");
  await placeCardIntoNode(page, "Кроссинговер в профазе I", "mit_3");
  await placeCardIntoNode(page, "Конъюгация и кроссинговер отсутствуют", "mei_3");

  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("hier_table_after_720", "vg_w3b_hier_table_after_720.png", { width: 1280, height: 720 });
  await captureScreen("hier_table_after_800", "vg_w3b_hier_table_after_800.png", { width: 1280, height: 800 });

  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugTable}_c`);

  // ── Scenario 3: Difficulty L2 (editable tier labels) & L3 (blind text slots) ──
  const slugDiff = `${RUN_ID}_diff`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugDiff}_m`, `${slugDiff}_t`);
  await saveTask(`${slugDiff}_m`, `${slugDiff}_t`, "t1", {
    id: "t1",
    type: "sequence_assembly",
    meta: {
      task_schema_version: "1.2",
      name: "Путь передачи нервного импульса",
      module: `${slugDiff}_m`,
      topic: `${slugDiff}_t`,
      id: "t1",
    },
    content: {
      prompt: "Восстановите схему рефлекторной дуги и назовите звенья по уровням",
      display_mode: "hierarchy",
      color_differentiation: true,
      elements: [
        { id: "arc_1", text: "Рецептор кожи" },
        { id: "arc_2", text: "Чувствительный нейрон" },
        { id: "arc_3", text: "Вставочный нейрон спинного мозга" },
        { id: "arc_4", text: "Двигательный нейрон и мышца" },
      ],
      levels: [
        { level_id: "tier_1", label: "Восприятие раздражения", blocks: ["arc_1"] },
        { level_id: "tier_2", label: "Проведение к центру", blocks: ["arc_2", "arc_3"] },
        { level_id: "tier_3", label: "Исполнительное звено", blocks: ["arc_4"] },
      ],
      nodes: [
        { node_id: "nd_rec", level_id: "tier_1", parent_id: null, slots: ["arc_1"], blocks: ["arc_1"] },
        { node_id: "nd_sens", level_id: "tier_2", parent_id: "nd_rec", slots: ["arc_2"], blocks: ["arc_2"] },
        { node_id: "nd_inter", level_id: "tier_2", parent_id: "nd_rec", slots: ["arc_3"], blocks: ["arc_3"] },
        { node_id: "nd_eff", level_id: "tier_3", parent_id: "nd_inter", slots: ["arc_4"], blocks: ["arc_4"] },
      ],
      settings: {
        difficulty: 1,
        display_mode: "hierarchy",
        color_differentiation: true,
        shuffle_elements: false,
      },
    },
    settings: {
      difficulty: 1,
      display_mode: "hierarchy",
      color_differentiation: true,
      shuffle_elements: false,
    },
  });
  await createComplex(`${slugDiff}_c`, "[VG-H] Tree L2-L3", [`${slugDiff}_m/${slugDiff}_t/t1`], {
    max_iterations: 3,
    adaptive_difficulty: true,
    escalation_on_success: true,
  });
  createdComplexes.push(`${slugDiff}_c`);

  // L2 run (`start_iteration: 2`)
  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugDiff}_c`, studentAuth, { start_iteration: 2 });
  await page.waitForSelector(".seqh-tier__input", { timeout: 10000 });
  const tierInputs = page.locator(".seqh-tier__input");
  await tierInputs.nth(0).fill("Восприятие раздражения");
  await tierInputs.nth(1).fill("Тормозной центр"); // deliberate wrong tier name
  await tierInputs.nth(2).fill("Исполнительное звено");

  await placeCardIntoNode(page, "Рецептор кожи", "nd_rec");
  await placeCardIntoNode(page, "Чувствительный нейрон", "nd_sens");
  await placeCardIntoNode(page, "Вставочный нейрон спинного мозга", "nd_inter");
  await placeCardIntoNode(page, "Двигательный нейрон и мышца", "nd_eff");

  await captureScreen("hier_l2_before", "vg_w3b_hier_l2_before_720.png", { width: 1280, height: 720 });
  await captureElementCrop(".seqh-viewport", "crop_hier_l2_tiers_before.png");
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("hier_l2_after", "vg_w3b_hier_l2_after_720.png", { width: 1280, height: 720 });
  await captureElementCrop('.seqh-tier[data-verdict="incorrect"]', "crop_hier_l2_tier2_after.png");

  // L3 run (`start_iteration: 3`)
  await startComplex(page, `${slugDiff}_c`, studentAuth, { start_iteration: 3 });
  await page.waitForSelector(".seqh-slot__input", { timeout: 10000 });
  const nodeInputs = page.locator(".seqh-slot__input");
  await nodeInputs.nth(0).fill("Рецептор кожи");
  await nodeInputs.nth(1).fill("Чувствительный нейрон");
  await nodeInputs.nth(2).fill("Аксон мозжечка"); // deliberate mismatch
  await nodeInputs.nth(3).fill("Двигательный нейрон и мышца");

  await captureScreen("hier_l3_before", "vg_w3b_hier_l3_before_720.png", { width: 1280, height: 720 });
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("hier_l3_after", "vg_w3b_hier_l3_after_720.png", { width: 1280, height: 720 }, { inputModality: "free_text" });
  await captureElementCrop('.seqh-node[data-node-id="nd_inter"]', "crop_hier_l3_node22_after.png");

  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugDiff}_c`);

  // ── Scenario 4: Large Hierarchy (>= 5 tiers, 13 nodes -> accordion + zoom + minimap) ──
  const slugLarge = `${RUN_ID}_lrg`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugLarge}_m`, `${slugLarge}_t`);
  await saveTask(`${slugLarge}_m`, `${slugLarge}_t`, "t1", {
    id: "t1",
    type: "sequence_assembly",
    meta: {
      task_schema_version: "1.2",
      name: "Таксономия цветкового растения",
      module: `${slugLarge}_m`,
      topic: `${slugLarge}_t`,
      id: "t1",
    },
    content: {
      prompt: "Распределите таксономические группы растений от царства до вида на разветвлённой схеме",
      display_mode: "hierarchy",
      color_differentiation: true,
      elements: [
        { id: "x1", text: "Царство Растения" },
        { id: "x2", text: "Покрытосеменные" },
        { id: "x3", text: "Голосеменные" },
        { id: "x4", text: "Класс Двудольные" },
        { id: "x5", text: "Класс Однодольные" },
        { id: "x6", text: "Класс Хвойные" },
        { id: "x7", text: "Розоцветные" },
        { id: "x8", text: "Бобовые" },
        { id: "x9", text: "Злаки" },
        { id: "x10", text: "Сосновые" },
        { id: "x11", text: "Шиповник майский" },
        { id: "x12", text: "Горох посевной" },
        { id: "x13", text: "Пшеница твёрдая" },
      ],
      levels: [
        { level_id: "t_king", label: "Царство", blocks: ["x1"] },
        { level_id: "t_div", label: "Отдел", blocks: ["x2", "x3"] },
        { level_id: "t_cls", label: "Класс", blocks: ["x4", "x5", "x6"] },
        { level_id: "t_fam", label: "Семейство", blocks: ["x7", "x8", "x9", "x10"] },
        { level_id: "t_sp", label: "Вид", blocks: ["x11", "x12", "x13"] },
      ],
      nodes: [
        { node_id: "n1", level_id: "t_king", parent_id: null, slots: ["x1"], blocks: ["x1"] },
        { node_id: "n2", level_id: "t_div", parent_id: "n1", slots: ["x2"], blocks: ["x2"] },
        { node_id: "n3", level_id: "t_div", parent_id: "n1", slots: ["x3"], blocks: ["x3"] },
        { node_id: "n4", level_id: "t_cls", parent_id: "n2", slots: ["x4"], blocks: ["x4"] },
        { node_id: "n5", level_id: "t_cls", parent_id: "n2", slots: ["x5"], blocks: ["x5"] },
        { node_id: "n6", level_id: "t_cls", parent_id: "n3", slots: ["x6"], blocks: ["x6"] },
        { node_id: "n7", level_id: "t_fam", parent_id: "n4", slots: ["x7"], blocks: ["x7"] },
        { node_id: "n8", level_id: "t_fam", parent_id: "n4", slots: ["x8"], blocks: ["x8"] },
        { node_id: "n9", level_id: "t_fam", parent_id: "n5", slots: ["x9"], blocks: ["x9"] },
        { node_id: "n10", level_id: "t_fam", parent_id: "n6", slots: ["x10"], blocks: ["x10"] },
        { node_id: "n11", level_id: "t_sp", parent_id: "n7", slots: ["x11"], blocks: ["x11"] },
        { node_id: "n12", level_id: "t_sp", parent_id: "n8", slots: ["x12"], blocks: ["x12"] },
        { node_id: "n13", level_id: "t_sp", parent_id: "n9", slots: ["x13"], blocks: ["x13"] },
      ],
      settings: {
        difficulty: 1,
        display_mode: "hierarchy",
        color_differentiation: true,
        shuffle_elements: false,
      },
    },
    settings: {
      difficulty: 1,
      display_mode: "hierarchy",
      color_differentiation: true,
      shuffle_elements: false,
    },
  });
  await createComplex(`${slugLarge}_c`, "[VG-H] Large 5x13", [`${slugLarge}_m/${slugLarge}_t/t1`]);
  createdComplexes.push(`${slugLarge}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugLarge}_c`, studentAuth);
  await page.waitForSelector('[data-sequenceui="available-tier-header"]', { timeout: 10000 });
  const largeMetrics = await page.evaluate(() => ({
    accordionHeaders: document.querySelectorAll('[data-sequenceui="available-tier-header"]').length,
    hasZoomSlider: Boolean(document.querySelector(".seqh-zoom-slider")),
    hasMinimap: Boolean(document.querySelector(".seqh-minimap")),
  }));
  console.log("[VG-H] largeMetrics =", largeMetrics);
  await captureScreen("hier_large_before_720", "vg_w3b_hier_large_before_720.png", { width: 1280, height: 720 });
  await captureScreen("hier_large_before_800", "vg_w3b_hier_large_before_800.png", { width: 1280, height: 800 });

  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugLarge}_c`);

  // ── Scenario 5: Multi-slot group nodes (1, 2 and 3 slots per node; correct + incorrect + missed) ──
  const slugMulti = `${RUN_ID}_ms`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugMulti}_m`, `${slugMulti}_t`);
  await saveTask(`${slugMulti}_m`, `${slugMulti}_t`, "t1", {
    id: "t1",
    type: "sequence_assembly",
    meta: {
      task_schema_version: "1.2",
      name: "Органеллы клетки и их функции",
      module: `${slugMulti}_m`,
      topic: `${slugMulti}_t`,
      id: "t1",
    },
    content: {
      prompt: "Сгруппируйте органеллы клетки по строению мембраны и укажите ключевые процессы",
      display_mode: "hierarchy",
      color_differentiation: true,
      elements: [
        { id: "e_mem", text: "Двумембранные органеллы" },
        { id: "e_single", text: "Одномембранные органеллы" },
        { id: "e_mito", text: "Митохондрия" },
        { id: "e_chloro", text: "Хлоропласт" },
        { id: "e_er", text: "Эндоплазматическая сеть" },
        { id: "e_golgi", text: "Аппарат Гольджи" },
        { id: "e_lyso", text: "Лизосома" },
        { id: "e_atp", text: "Синтез АТФ" },
        { id: "e_photo", text: "Фотосинтез" },
      ],
      levels: [
        { level_id: "lvl_type", label: "Тип органелл", blocks: ["e_mem", "e_single"] },
        {
          level_id: "lvl_ex",
          label: "Примеры органелл",
          blocks: ["e_mito", "e_chloro", "e_er", "e_golgi", "e_lyso"],
        },
        { level_id: "lvl_proc", label: "Ключевые процессы", blocks: ["e_atp", "e_photo"] },
      ],
      nodes: [
        { node_id: "n_mem", level_id: "lvl_type", parent_id: null, slots: ["e_mem"], blocks: ["e_mem"] },
        { node_id: "n_single", level_id: "lvl_type", parent_id: null, slots: ["e_single"], blocks: ["e_single"] },
        {
          node_id: "n_mem_grp",
          level_id: "lvl_ex",
          parent_id: "n_mem",
          slots: ["e_mito", "e_chloro"],
          blocks: ["e_mito", "e_chloro"],
        },
        {
          node_id: "n_single_grp",
          level_id: "lvl_ex",
          parent_id: "n_single",
          slots: ["e_er", "e_golgi", "e_lyso"],
          blocks: ["e_er", "e_golgi", "e_lyso"],
        },
        {
          node_id: "n_proc",
          level_id: "lvl_proc",
          parent_id: "n_mem_grp",
          slots: ["e_atp", "e_photo"],
          blocks: ["e_atp", "e_photo"],
        },
      ],
      settings: {
        difficulty: 1,
        display_mode: "hierarchy",
        color_differentiation: true,
        shuffle_elements: false,
        level_order_matters: false,
        sequence_within_level_matters: false,
      },
    },
    settings: {
      difficulty: 1,
      display_mode: "hierarchy",
      color_differentiation: true,
      shuffle_elements: false,
      level_order_matters: false,
      sequence_within_level_matters: false,
    },
  });
  await createComplex(`${slugMulti}_c`, "[VG-H] Multi-slot Nodes", [`${slugMulti}_m/${slugMulti}_t/t1`]);
  createdComplexes.push(`${slugMulti}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugMulti}_c`, studentAuth);
  await page.waitForSelector('.seqh-node[data-slot-count="3"]', { timeout: 10000 });
  await captureScreen("hier_multislot_before", "vg_w3b_hier_multislot_before_720.png", { width: 1280, height: 720 });

  await placeCardIntoNode(page, "Двумембранные органеллы", "n_mem", 0);
  await placeCardIntoNode(page, "Одномембранные органеллы", "n_single", 0);
  await placeCardIntoNode(page, "Митохондрия", "n_mem_grp", 0);
  await placeCardIntoNode(page, "Лизосома", "n_mem_grp", 0);
  await placeCardIntoNode(page, "Эндоплазматическая сеть", "n_single_grp", 0);
  await placeCardIntoNode(page, "Аппарат Гольджи", "n_single_grp", 0);
  await placeCardIntoNode(page, "Синтез АТФ", "n_proc", 0);
  await placeCardIntoNode(page, "Фотосинтез", "n_proc", 0);

  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await captureScreen("hier_multislot_after_720", "vg_w3b_hier_multislot_after_720.png", { width: 1280, height: 720 });
  await captureScreen("hier_multislot_after_800", "vg_w3b_hier_multislot_after_800.png", { width: 1280, height: 800 });

  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugMulti}_c`);
} finally {
  registerRuntimeContext(BASE_URL, authorAuth);
  for (const cid of createdComplexes) {
    await deleteComplexSafe(cid);
  }
  await browser.close();
}

fs.writeFileSync(
  path.join(OUT_DIR, "wave3b_hierarchy_sensors.json"),
  JSON.stringify(sensorRuns, null, 2),
  "utf8"
);
console.log(
  JSON.stringify(
    {
      totalScreens: sensorRuns.length,
      summary: sensorRuns.map(({ screenId, viewport, filename, findings }) => ({
        screenId,
        viewport,
        filename,
        findings,
      })),
    },
    null,
    2
  )
);
