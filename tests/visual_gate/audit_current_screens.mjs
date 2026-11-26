import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runWholeRootSensors } from "./whole_root_sensors.mjs";
import { buildPanelBriefs } from "./critic_brief_builder.mjs";
import { computeGateVerdict, formatRegistryMarkdown } from "./verdict.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.resolve(process.env.VISUAL_GATE_OUT_DIR || path.join(REPO_ROOT, "artifacts", "visual_gate"));
fs.mkdirSync(OUT_DIR, { recursive: true });

const BASE_URL = process.env.ACTRA_BASE_URL || "http://127.0.0.1:8000";

const { chromium } = await import(pathToFileURL(path.join(REPO_ROOT, "node_modules/playwright/index.mjs")).href);
const { makeRunId, waitForPageStable } = await import(pathToFileURL(path.join(REPO_ROOT, "tests/complex_audit/helpers/base.mjs")).href);
const { bootstrapHostedAuthSession, ensureHostedBrowserAuth, maybeAttachAuthHeaders, registerRuntimeContext } = await import(
  pathToFileURL(path.join(REPO_ROOT, "tests/complex_audit/helpers/runtime_context.mjs")).href
);
const { fetchJson, assertApiOk } = await import(pathToFileURL(path.join(REPO_ROOT, "tests/complex_audit/helpers/data_seed.mjs")).href);

const RUN_ID = makeRunId("vg");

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
  await assertApiOk(
    await fetchJson(
      BASE_URL,
      `/api/editor/task/${encodeURIComponent(moduleId)}/${encodeURIComponent(topicId)}/${encodeURIComponent(taskId)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    ),
    `save_${taskId}`
  );
}

async function createComplex(complexId, name, taskRefs, settings = {}) {
  await assertApiOk(
    await fetchJson(BASE_URL, "/api/complexes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: complexId,
        name,
        description: "Visual Gate Audit Run",
        tasks: taskRefs,
        chains: [taskRefs],
        settings: {
          max_iterations: 1,
          adaptive_difficulty: false,
          escalation_on_success: false,
          error_pool_enabled: false,
          smart_retry_max_copies_per_task: 0,
          smart_retry_training_control_enabled: false,
          ...settings,
        },
        created_via: "manual_editor",
      }),
    }),
    `create_${complexId}`
  );
}

async function startComplex(page, complexId, startOptions = {}) {
  const startRes = await fetchJson(BASE_URL, `/api/session/${encodeURIComponent(complexId)}/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ force: true, start_iteration: 1, ...startOptions }),
  });
  const data = assertApiOk(startRes, `start_${complexId}`);
  const sessionId = data.session_id || data.session?.session_id || data.id;
  await page.goto(`${BASE_URL}/session/${encodeURIComponent(sessionId)}`);
  await waitForPageStable(page);
  const authorBtnVisible = await page.locator("#s1-author-note-btn").isVisible().catch(() => false);
  if (authorBtnVisible) {
    throw new Error(`Expected student view without #s1-author-note-btn visible for session ${sessionId}`);
  }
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

const authorAuth = await bootstrapHostedAuthSession(BASE_URL, `author_${RUN_ID.slice(-12)}`);
const studentAuth = await bootstrapHostedAuthSession(BASE_URL, `stud_${RUN_ID.slice(-12)}`);
if (authorAuth.userId && studentAuth.userId && authorAuth.userId === studentAuth.userId) {
  throw new Error(`Expected distinct author and student user IDs, got ${authorAuth.userId}`);
}
registerRuntimeContext(BASE_URL, authorAuth);
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();

const createdComplexes = [];
const sensorRuns = [];
const passports = [];

try {
  // ── Screen A: SequenceUI (1-level order task) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugSeq = `${RUN_ID}_seq`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugSeq}_m`, `${slugSeq}_t`);
  await saveTask(`${slugSeq}_m`, `${slugSeq}_t`, "t1", {
    id: "t1",
    type: "sequence_assembly",
    meta: {
      task_schema_version: "1.2",
      name: "Клеточное дыхание",
      module: `${slugSeq}_m`,
      topic: `${slugSeq}_t`,
      id: "t1",
    },
    content: {
      prompt: "Расположите этапы клеточного дыхания в правильной последовательности",
      elements: [
        { id: "elem_3", text: "Цикл трикарбоновых кислот и дыхательная цепь", image: null },
        { id: "elem_1", text: "Гликолиз в цитоплазме", image: null },
        { id: "elem_2", text: "Окислительное декарбоксилирование пирувата", image: null },
      ],
      levels: [
        {
          level_id: "level_1",
          level_name: "Последовательность",
          blocks: ["elem_1", "elem_2", "elem_3"],
        },
      ],
      sequence: [
        {
          level_id: "level_1",
          title: "Последовательность",
          items: [
            { id: "elem_1", label: "Гликолиз в цитоплазме" },
            { id: "elem_2", label: "Окислительное декарбоксилирование пирувата" },
            { id: "elem_3", label: "Цикл трикарбоновых кислот и дыхательная цепь" },
          ],
        },
      ],
      level_order_matters: false,
      sequence_within_level_matters: true,
    },
    settings: {
      difficulty: 1,
      level_order_matters: false,
      sequence_within_level_matters: true,
      shuffle_elements: false,
    },
  });
  await createComplex(`${slugSeq}_c`, "[VG] Sequence 1-Level", [`${slugSeq}_m/${slugSeq}_t/t1`], { max_iterations: 2 });
  createdComplexes.push(`${slugSeq}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await ensureHostedBrowserAuth(page, BASE_URL);
  await startComplex(page, `${slugSeq}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('[data-sequenceui="available-item"]', { timeout: 10000 });
  await page.waitForTimeout(200);

  const seqBefore720 = path.join(OUT_DIR, "vg_sequence_before_720.png");
  await page.screenshot({ path: seqBefore720 });
  sensorRuns.push({
    screenId: "sequence_single_level_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  // Trigger wrong order (3, 2, 1) -> 1 correct middle element, 2 incorrect
  for (const label of [
    "Цикл трикарбоновых кислот и дыхательная цепь",
    "Окислительное декарбоксилирование пирувата",
    "Гликолиз в цитоплазме",
  ]) {
    await page.locator('[data-sequenceui="available-item"]', { hasText: label }).first().click();
    await page.locator('[data-sequenceui-slot="true"]').first().click();
  }
  await page.click("#check-answer-btn");
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 8000 });
  await page.waitForTimeout(650);

  const seqAfter720 = path.join(OUT_DIR, "vg_sequence_after_720.png");
  await page.screenshot({ path: seqAfter720 });
  sensorRuns.push({
    screenId: "sequence_single_level_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  const seqAfter800 = path.join(OUT_DIR, "vg_sequence_after_800.png");
  await page.screenshot({ path: seqAfter800 });
  sensorRuns.push({
    screenId: "sequence_single_level_after",
    viewport: "1280x800",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  passports.push({
    screenId: "sequence_single_level",
    persona: "Ученик или студент, запоминающий последовательность этапов темы по своему конспекту",
    primaryJob: "Прочитать условие задачи, расставить этапы в правильном порядке, а после проверки увидеть свои ошибки и сравнить с эталоном",
    usageContext: "Скриншоты состояния до ответа (1280x720) и после проверки с частично неверным ответом (1280x720 и 1280x800)",
    screenshots: [seqBefore720, seqAfter720, seqAfter800],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugSeq}_c`);

  // ── Screen A2: SequenceUI (2-level task to verify .seq-level-index & multi-level grouping) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugSeq2 = `${RUN_ID}_seq2`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugSeq2}_m`, `${slugSeq2}_t`);
  await saveTask(`${slugSeq2}_m`, `${slugSeq2}_t`, "t1", {
    id: "t1",
    type: "sequence_assembly",
    meta: {
      task_schema_version: "1.2",
      name: "Приготовление раствора",
      module: `${slugSeq2}_m`,
      topic: `${slugSeq2}_t`,
      id: "t1",
    },
    content: {
      prompt: "Распределите действия приготовления раствора по этапам.",
      elements: [
        { id: "prep_1", text: "Проверить расчёты и посуду" },
        { id: "prep_2", text: "Отмерить сухое вещество" },
        { id: "exec_1", text: "Растворить в части воды" },
        { id: "exec_2", text: "Довести объём до метки" },
      ],
      levels: [
        { level_id: "lvl_prep", level_name: "Подготовка", blocks: ["prep_1", "prep_2"] },
        { level_id: "lvl_exec", level_name: "Выполнение", blocks: ["exec_1", "exec_2"] },
      ],
      sequence: [
        {
          level_id: "lvl_prep",
          title: "Подготовка",
          items: [
            { id: "prep_1", label: "Проверить расчёты и посуду" },
            { id: "prep_2", label: "Отмерить сухое вещество" },
          ],
        },
        {
          level_id: "lvl_exec",
          title: "Выполнение",
          items: [
            { id: "exec_1", label: "Растворить в части воды" },
            { id: "exec_2", label: "Довести объём до метки" },
          ],
        },
      ],
      level_order_matters: false,
      sequence_within_level_matters: true,
    },
    settings: {
      difficulty: 1,
      level_order_matters: false,
      sequence_within_level_matters: true,
      shuffle_elements: false,
    },
  });
  await createComplex(`${slugSeq2}_c`, "[VG] Sequence 2-Level", [`${slugSeq2}_m/${slugSeq2}_t/t1`]);
  createdComplexes.push(`${slugSeq2}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugSeq2}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('[data-sequenceui="available-item"]', { timeout: 10000 });
  await page.waitForTimeout(200);
  const seq2Before720 = path.join(OUT_DIR, "vg_sequence2_before_720.png");
  await page.screenshot({ path: seq2Before720 });
  sensorRuns.push({
    screenId: "sequence_multi_level_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  const seq2Before800 = path.join(OUT_DIR, "vg_sequence2_before_800.png");
  await page.screenshot({ path: seq2Before800 });
  sensorRuns.push({
    screenId: "sequence_multi_level_before",
    viewport: "1280x800",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  passports.push({
    screenId: "sequence_multi_level",
    persona: "Ученик или студент, распределяющий шаги лабораторного алгоритма по именованным этапам",
    primaryJob: "Прочитать условие, различить два именованных уровня [1] Подготовка и [2] Выполнение, и понять порядок шагов",
    usageContext: "Скриншоты двухуровневого задания до ответа на 1280x720 и 1280x800",
    screenshots: [seq2Before720, seq2Before800],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugSeq2}_c`);

  // ── Screen B: MistakesUI (text_errors mode) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugMe = `${RUN_ID}_me`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugMe}_m`, `${slugMe}_t`);
  const errText = "При фотосинтезе растения поглощают углекислый газ и выделяют азот на свету.";
  const idxWrong = errText.indexOf("азот");
  await saveTask(`${slugMe}_m`, `${slugMe}_t`, "t1", {
    id: "t1",
    type: "click",
    subtype: "error_detection",
    meta: {
      task_schema_version: "1.2",
      name: "Фотосинтез у растений",
      module: `${slugMe}_m`,
      topic: `${slugMe}_t`,
      id: "t1",
    },
    content: {
      mode: "text_errors",
      subtype: "error_detection",
      text: errText,
      reference_text: "При фотосинтезе растения поглощают углекислый газ и выделяют кислород на свету.",
      error_spans: [{ start: idxWrong, end: idxWrong + "азот".length, is_correct: false }],
    },
    settings: { difficulty: 1 },
  });
  await createComplex(`${slugMe}_c`, "[VG] Mistakes Errors", [`${slugMe}_m/${slugMe}_t/t1`]);
  createdComplexes.push(`${slugMe}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugMe}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector(".word-btn", { timeout: 10000 });
  await page.waitForTimeout(200);

  const meBefore720 = path.join(OUT_DIR, "vg_mistakes_errors_before_720.png");
  await page.screenshot({ path: meBefore720 });
  sensorRuns.push({
    screenId: "mistakes_text_errors_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  // Click neutral word first (false positive) + click target word -> auto-submits with false positive
  await page.locator(".word-btn").nth(0).click();
  await page.waitForTimeout(100);
  await page.locator('.word-btn[data-target="true"]').first().click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(650);

  const meAfter720 = path.join(OUT_DIR, "vg_mistakes_errors_after_720.png");
  await page.screenshot({ path: meAfter720 });
  sensorRuns.push({
    screenId: "mistakes_text_errors_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  const meAfter800 = path.join(OUT_DIR, "vg_mistakes_errors_after_800.png");
  await page.screenshot({ path: meAfter800 });
  sensorRuns.push({
    screenId: "mistakes_text_errors_after",
    viewport: "1280x800",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  passports.push({
    screenId: "mistakes_text_errors",
    persona: "Ученик или студент, тренирующийся находить смысловые ошибки в определениях из учебника",
    primaryJob: "Прочитать текст утверждения, отметить ошибочное слово и после проверки быстро понять, где ошибка и как звучит верная формулировка",
    usageContext: "Скриншоты состояния до ответа (1280x720) и после выбора одного лишнего слова и одного правильного слова-ошибки (1280x720 и 1280x800)",
    screenshots: [meBefore720, meAfter720, meAfter800],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugMe}_c`);

  // ── Screen B1b: MistakesUI (editor payload WITHOUT reference_text) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugMeNoRef = `${RUN_ID}_menoref`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugMeNoRef}_m`, `${slugMeNoRef}_t`);
  const noRefText = "У человека большой круг кровообращения начинается в правом желудочке сердца.";
  const idxNoRefErr = noRefText.indexOf("правом");
  await saveTask(`${slugMeNoRef}_m`, `${slugMeNoRef}_t`, "t1", {
    id: "t1",
    type: "click",
    subtype: "error_detection",
    meta: {
      task_schema_version: "1.2",
      name: "Круги кровообращения (без эталона)",
      module: `${slugMeNoRef}_m`,
      topic: `${slugMeNoRef}_t`,
      id: "t1",
    },
    content: {
      mode: "text_errors",
      subtype: "error_detection",
      prompt: "Найдите ошибку в тексте",
      text: noRefText,
      reference_text: "",
      reference_spans: [],
      error_spans: [{ start: idxNoRefErr, end: idxNoRefErr + "правом".length, label: null, is_correct: false }],
      required_correct: 1,
      require_all_errors: true,
    },
    settings: { difficulty: 1 },
  });
  await createComplex(`${slugMeNoRef}_c`, "[VG] Mistakes NoRef", [`${slugMeNoRef}_m/${slugMeNoRef}_t/t1`]);
  createdComplexes.push(`${slugMeNoRef}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugMeNoRef}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('.word-btn[data-target="true"]', { timeout: 10000 });
  await page.mouse.move(0, 0);
  await page.locator('.word-btn[data-target="true"]').first().click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(350);
  const meNoRefAfter720 = path.join(OUT_DIR, "vg_mistakes_noref_after_720.png");
  await page.screenshot({ path: meNoRefAfter720 });
  sensorRuns.push({
    screenId: "mistakes_text_errors_noref_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  passports.push({
    screenId: "mistakes_text_errors_noref",
    persona: "Ученик, решающий задание из редактора, где автор не заполнял поле эталонного текста",
    primaryJob: "Найти ошибочное слово и увидеть явное подтверждение верного выбора даже без подстановки замены",
    usageContext: "Скриншот после верного ответа в задании без reference_text на 1280x720",
    screenshots: [meNoRefAfter720],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugMeNoRef}_c`);

  // ── Screen A3: SequenceUI (3-level task, 6 steps) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugSeq3 = `${RUN_ID}_seq3`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugSeq3}_m`, `${slugSeq3}_t`);
  await saveTask(`${slugSeq3}_m`, `${slugSeq3}_t`, "t1", {
    id: "t1",
    type: "sequence_assembly",
    meta: {
      task_schema_version: "1.2",
      name: "Этапы клеточного деления",
      module: `${slugSeq3}_m`,
      topic: `${slugSeq3}_t`,
      id: "t1",
    },
    content: {
      prompt: "Распределите события митоза по трём последовательным этапам.",
      elements: [
        { id: "s1a", text: "Спирализация хромосом" },
        { id: "s1b", text: "Распад ядерной оболочки" },
        { id: "s2a", text: "Выстраивание по экватору" },
        { id: "s2b", text: "Прикрепление нитей веретена" },
        { id: "s3a", text: "Расхождение хроматид к полюсам" },
        { id: "s3b", text: "Формирование двух ядер" },
      ],
      levels: [
        { level_id: "l1", level_name: "Профаза", blocks: ["s1a", "s1b"] },
        { level_id: "l2", level_name: "Метафаза", blocks: ["s2a", "s2b"] },
        { level_id: "l3", level_name: "Анафаза и телофаза", blocks: ["s3a", "s3b"] },
      ],
      sequence: [
        { level_id: "l1", title: "Профаза", items: [{ id: "s1a", label: "Спирализация хромосом" }, { id: "s1b", label: "Распад ядерной оболочки" }] },
        { level_id: "l2", title: "Метафаза", items: [{ id: "s2a", label: "Выстраивание по экватору" }, { id: "s2b", label: "Прикрепление нитей веретена" }] },
        { level_id: "l3", title: "Анафаза и телофаза", items: [{ id: "s3a", label: "Расхождение хроматид к полюсам" }, { id: "s3b", label: "Формирование двух ядер" }] },
      ],
      level_order_matters: true,
      sequence_within_level_matters: true,
    },
    settings: {
      difficulty: 1,
      level_order_matters: true,
      sequence_within_level_matters: true,
      shuffle_elements: false,
    },
  });
  await createComplex(`${slugSeq3}_c`, "[VG] Sequence 3-Level", [`${slugSeq3}_m/${slugSeq3}_t/t1`]);
  createdComplexes.push(`${slugSeq3}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugSeq3}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('[data-sequenceui="available-item"]', { timeout: 10000 });
  await page.waitForTimeout(200);
  const seq3Before720 = path.join(OUT_DIR, "vg_sequence3_before_720.png");
  await page.screenshot({ path: seq3Before720 });
  sensorRuns.push({
    screenId: "sequence_multi_level_3plus_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  const seq3Before800 = path.join(OUT_DIR, "vg_sequence3_before_800.png");
  await page.screenshot({ path: seq3Before800 });
  sensorRuns.push({
    screenId: "sequence_multi_level_3plus_before",
    viewport: "1280x800",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  passports.push({
    screenId: "sequence_multi_level_3plus",
    persona: "Ученик или студент, распределяющий шаги биологического процесса по 3 этапам",
    primaryJob: "Увидеть все 3 этапа, понять нумерацию слотов 1.1–3.2 и выбрать нужные карточки из доступных элементов без прокрутки и пустых боковых колонок",
    usageContext: "Скриншоты трёхуровневого задания (6 шагов) до ответа на 1280x720 и 1280x800",
    screenshots: [seq3Before720, seq3Before800],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugSeq3}_c`);

  // ── Screen A4: SequenceUI (12 bulky multi-line available items, capped scrollable inline dock) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugSeqBulky = `${RUN_ID}_seqbulky`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugSeqBulky}_m`, `${slugSeqBulky}_t`);
  const bulkyItems = Array.from({ length: 12 }, (_, idx) => ({
    id: `bk${idx + 1}`,
    text: `Подробный этап ${idx + 1}: подготовка лабораторного раствора, проверка калибровки прибора и фиксация показаний температуры.`,
  }));
  await saveTask(`${slugSeqBulky}_m`, `${slugSeqBulky}_t`, "t1", {
    id: "t1",
    type: "sequence_assembly",
    meta: {
      task_schema_version: "1.2",
      name: "Лабораторный протокол (12 подробных шагов)",
      module: `${slugSeqBulky}_m`,
      topic: `${slugSeqBulky}_t`,
      id: "t1",
    },
    content: {
      prompt: "Выберите нужные шаги для двух этапов протокола",
      elements: bulkyItems,
      levels: [
        { level_id: "b_l1", label: "Подготовка образца", blocks: ["bk1", "bk2"] },
        { level_id: "b_l2", label: "Проведение измерения", blocks: ["bk3", "bk4"] },
      ],
      settings: {
        difficulty: 1,
        level_order_matters: false,
        sequence_within_level_matters: true,
        shuffle_elements: false,
      },
    },
    settings: {
      difficulty: 1,
      level_order_matters: false,
      sequence_within_level_matters: true,
      shuffle_elements: false,
    },
  });
  await createComplex(`${slugSeqBulky}_c`, "[VG] Sequence Bulky", [`${slugSeqBulky}_m/${slugSeqBulky}_t/t1`]);
  createdComplexes.push(`${slugSeqBulky}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugSeqBulky}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('[data-sequenceui="available-item"]', { timeout: 10000 });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  const seqBulkyBefore720 = path.join(OUT_DIR, "vg_sequence_bulky_before_720.png");
  await page.screenshot({ path: seqBulkyBefore720 });
  const bulkyMetrics = await page.evaluate(() => {
    const list = document.querySelector('[data-sequenceui="available-list"]');
    return {
      listClientHeight: list ? Math.round(list.clientHeight) : 0,
      listScrollHeight: list ? Math.round(list.scrollHeight) : 0,
      docOverflowY: document.documentElement.scrollHeight > window.innerHeight + 2,
    };
  });
  console.info("[VG] bulky sequence dock metrics =", bulkyMetrics);
  sensorRuns.push({
    screenId: "sequence_bulky_dock_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugSeqBulky}_c`);

  // ── Screen B2: MistakesUI (long multi-paragraph text_errors) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugMeLong = `${RUN_ID}_melong`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugMeLong}_m`, `${slugMeLong}_t`);
  const longP1 = "Клеточное дыхание обеспечивает организм энергией АТФ и протекает в несколько последовательных стадий в цитоплазме и митохондриях.";
  const longP2Err = "На первом этапе (гликолизе) одна молекула глюкозы расщепляется до двух молекул пирувата с выходом 38 молекул АТФ в цитоплазме.";
  const longP2Ref = "На первом этапе (гликолизе) одна молекула глюкозы расщепляется до двух молекул пирувата с выходом 2 молекул АТФ в цитоплазме.";
  const longP3 = "Затем пируват переносится в матрикс митохондрий, где включается в цикл трикарбоновых кислот и последующее окислительное фосфорилирование.";
  const longText = `${longP1}\n${longP2Err}\n${longP3}`;
  const longRef = `${longP1}\n${longP2Ref}\n${longP3}`;
  const idx38 = longText.indexOf("38");
  const idx2 = longRef.indexOf("2 молекул");
  await saveTask(`${slugMeLong}_m`, `${slugMeLong}_t`, "t1", {
    id: "t1",
    type: "click",
    subtype: "error_detection",
    meta: {
      task_schema_version: "1.2",
      name: "Клеточное дыхание (многоабзацный разбор)",
      module: `${slugMeLong}_m`,
      topic: `${slugMeLong}_t`,
      id: "t1",
    },
    content: {
      mode: "text_errors",
      subtype: "error_detection",
      text: longText,
      reference_text: longRef,
      error_spans: [{ start: idx38, end: idx38 + 2, is_correct: false }],
      reference_spans: [{ start: idx2, end: idx2 + 1 }],
    },
    settings: { difficulty: 1 },
  });
  await createComplex(`${slugMeLong}_c`, "[VG] Mistakes Long", [`${slugMeLong}_m/${slugMeLong}_t/t1`]);
  createdComplexes.push(`${slugMeLong}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugMeLong}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('.word-btn[data-target="true"]', { timeout: 10000 });
  await page.locator('.word-btn[data-target="true"]').first().click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(550);
  const meLongAfter720 = path.join(OUT_DIR, "vg_mistakes_long_after_720.png");
  await page.screenshot({ path: meLongAfter720 });
  sensorRuns.push({
    screenId: "mistakes_text_errors_long_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  passports.push({
    screenId: "mistakes_text_errors_long",
    persona: "Ученик или студент, проверяющий длинный конспект из трёх абзацев",
    primaryJob: "Найти ошибку в одном из абзацев и увидеть исправление inline и только изменённый фрагмент в эталоне без дублирования всех трёх абзацев",
    usageContext: "Скриншот многоабзацного задания после нахождения ошибки на 1280x720",
    screenshots: [meLongAfter720],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugMeLong}_c`);

  // ── Screen B2b: MistakesUI (HUGE text_errors, 24 paragraphs) + short-text vertical placement ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugMeHuge = `${RUN_ID}_mehuge`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugMeHuge}_m`, `${slugMeHuge}_t`);
  const hugeParas = Array.from({ length: 24 }, (_, i) => `${longP1} Абзац ${i + 1}: ${longP3}`);
  const hugeErrParas = hugeParas.slice();
  hugeErrParas[20] = `${longP2Err}`;
  const hugeRefParas = hugeParas.slice();
  hugeRefParas[20] = `${longP2Ref}`;
  const hugeText = hugeErrParas.join("\n");
  const hugeRef = hugeRefParas.join("\n");
  const hugeIdx38 = hugeText.indexOf("38 молекул");
  const hugeIdx2 = hugeRef.indexOf("2 молекул");
  await saveTask(`${slugMeHuge}_m`, `${slugMeHuge}_t`, "t1", {
    id: "t1",
    type: "click",
    subtype: "error_detection",
    meta: {
      task_schema_version: "1.2",
      name: "Огромный конспект (24 абзаца)",
      module: `${slugMeHuge}_m`,
      topic: `${slugMeHuge}_t`,
      id: "t1",
    },
    content: {
      mode: "text_errors",
      subtype: "error_detection",
      text: hugeText,
      reference_text: hugeRef,
      error_spans: [{ start: hugeIdx38, end: hugeIdx38 + 2, is_correct: false }],
      reference_spans: [{ start: hugeIdx2, end: hugeIdx2 + 1 }],
    },
    settings: { difficulty: 1 },
  });
  await createComplex(`${slugMeHuge}_c`, "[VG] Mistakes Huge", [`${slugMeHuge}_m/${slugMeHuge}_t/t1`]);
  createdComplexes.push(`${slugMeHuge}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugMeHuge}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('.word-btn[data-target="true"]', { timeout: 10000 });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  const meHugeBefore720 = path.join(OUT_DIR, "vg_mistakes_huge_before_720.png");
  await page.screenshot({ path: meHugeBefore720 });
  await page.locator('.word-btn[data-target="true"]').first().scrollIntoViewIfNeeded();
  await page.locator('.word-btn[data-target="true"]').first().click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(550);
  const hugeNextBtnReachable = await page.evaluate(() => {
    const b = document.querySelector("#next-task-btn");
    if (!b) return false;
    b.scrollIntoView({ block: "center" });
    const r = b.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight;
  });
  console.info("[VG] huge text: next button reachable by scroll =", hugeNextBtnReachable);
  const meHugeAfter720 = path.join(OUT_DIR, "vg_mistakes_huge_after_720.png");
  await page.screenshot({ path: meHugeAfter720 });
  sensorRuns.push({
    screenId: "mistakes_text_errors_huge_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page, { allowVerticalScroll: true }),
    allowSensorsOnly: true,
  });
  passports.push({
    screenId: "mistakes_text_errors_huge",
    persona: "Ученик или студент, проверяющий очень длинный конспект (24 абзаца)",
    primaryJob: "Прокрутить длинный текст, найти ошибку и после проверки дойти до кнопки перехода дальше",
    usageContext: "Скриншоты огромного задания до ответа и после нахождения ошибки на 1280x720",
    screenshots: [meHugeBefore720, meHugeAfter720],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugMeHuge}_c`);

  // ── Screen B3: MistakesUI (text_choice) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugMc = `${RUN_ID}_mc`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugMc}_m`, `${slugMc}_t`);
  await saveTask(`${slugMc}_m`, `${slugMc}_t`, "t1", {
    id: "t1",
    type: "click",
    subtype: "error_detection",
    meta: {
      task_schema_version: "1.2",
      name: "Выбор верной формулировки",
      module: `${slugMc}_m`,
      topic: `${slugMc}_t`,
      id: "t1",
    },
    content: {
      mode: "text_choice",
      subtype: "error_detection",
      choice_prompt: "Выберите утверждение без биологической ошибки",
      options: [
        { id: "opt_1", text: "Рибосомы отвечают за синтез белка на матрице иРНК.", is_correct: true },
        { id: "opt_2", text: "Митохондрии синтезируют глюкозу из углекислого газа на свету.", is_correct: false },
        { id: "opt_3", text: "Лизосомы содержат хлорофилл для проведения фотосинтеза.", is_correct: false },
      ],
    },
    settings: { difficulty: 1 },
  });
  await createComplex(`${slugMc}_c`, "[VG] Mistakes Choice", [`${slugMc}_m/${slugMc}_t/t1`]);
  createdComplexes.push(`${slugMc}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugMc}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector(".choice-card", { timeout: 10000 });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  const mcBefore720 = path.join(OUT_DIR, "vg_mistakes_choice_before_720.png");
  await page.screenshot({ path: mcBefore720 });
  sensorRuns.push({
    screenId: "mistakes_text_choice_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  await page.locator(".choice-card button").nth(1).click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 8000 });
  await page.waitForTimeout(450);
  const mcAfter720 = path.join(OUT_DIR, "vg_mistakes_choice_after_720.png");
  await page.screenshot({ path: mcAfter720 });
  sensorRuns.push({
    screenId: "mistakes_text_choice_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  passports.push({
    screenId: "mistakes_text_choice",
    persona: "Ученик или студент, выбирающий верное утверждение из 3 вариантов",
    primaryJob: "Прочитать вопрос, выбрать один из вариантов ответа и после проверки увидеть верный и ошибочный выбор",
    usageContext: "Скриншоты text_choice до и после проверки на 1280x720",
    screenshots: [mcBefore720, mcAfter720],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugMc}_c`);

  // ── Screen C: OpenAnswerUI (single question, keywords + reference_answer) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugOa = `${RUN_ID}_oa`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugOa}_m`, `${slugOa}_t`);
  await saveTask(`${slugOa}_m`, `${slugOa}_t`, "t1", {
    id: "t1",
    type: "open_answer",
    meta: {
      task_schema_version: "1.2",
      name: "Значение фотосинтеза",
      module: `${slugOa}_m`,
      topic: `${slugOa}_t`,
      id: "t1",
    },
    content: {
      prompt: "Объясните роль хлорофилла в световой фазе фотосинтеза.",
      question: "Объясните роль хлорофилла в световой фазе фотосинтеза.",
      keywords: ["энергию света", "АТФ"],
      reference_answer: "Хлорофилл поглощает энергию света и переводит её в химическую энергию молекул АТФ.",
      case_sensitive: false,
      sequence_matters: false,
    },
    settings: {
      difficulty: 1,
      time_limit: null,
      allow_hints: false,
      shuffle_questions: false,
      shuffle_answers: false,
    },
  });
  await createComplex(`${slugOa}_c`, "[VG] OpenAnswer", [`${slugOa}_m/${slugOa}_t/t1`]);
  createdComplexes.push(`${slugOa}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugOa}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector("textarea.oa-answer-input", { timeout: 10000 });
  await page.evaluate(() => {
    const ta = document.querySelector("textarea.oa-answer-input");
    if (ta) ta.blur();
  });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  const oaBefore720 = path.join(OUT_DIR, "vg_open_answer_before_720.png");
  await page.screenshot({ path: oaBefore720 });
  sensorRuns.push({
    screenId: "open_answer_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  await page.locator("textarea.oa-answer-input").fill("Хлорофилл поглощает энергию света в листьях.");
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(350);
  const oaAfter720 = path.join(OUT_DIR, "vg_open_answer_after_720.png");
  await page.screenshot({ path: oaAfter720 });
  sensorRuns.push({
    screenId: "open_answer_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  const oaAfter800 = path.join(OUT_DIR, "vg_open_answer_after_800.png");
  await page.screenshot({ path: oaAfter800 });
  sensorRuns.push({
    screenId: "open_answer_after",
    viewport: "1280x800",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  passports.push({
    screenId: "open_answer",
    persona: "Школьник или студент, пишущий развёрнутый ответ на теоретический вопрос",
    primaryJob: "Прочитать вопрос, ввести ответ, проверить его и сразу увидеть статус, недостающие ключевые слова и эталонный ответ",
    usageContext: "Скриншоты OpenAnswerUI до ответа и после неполного ответа на 1280x720 и 1280x800",
    screenshots: [oaBefore720, oaAfter720, oaAfter800],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugOa}_c`);

  // ── Screen D: TestUI (3 questions, L1 single_choice) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugTest = `${RUN_ID}_test`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugTest}_m`, `${slugTest}_t`);
  await saveTask(`${slugTest}_m`, `${slugTest}_t`, "t1", {
    id: "t1",
    type: "test",
    meta: {
      task_schema_version: "1.2",
      name: "Строение клетки (тест)",
      module: `${slugTest}_m`,
      topic: `${slugTest}_t`,
      id: "t1",
    },
    content: {
      questions: [
        {
          id: 0,
          text: "Какая органелла отвечает за синтез АТФ в эукариотической клетке?",
          answers: [
            { text: "Митохондрия", correct: true },
            { text: "Аппарат Гольджи", correct: false },
            { text: "Лизосома", correct: false },
            { text: "Рибосома", correct: false },
          ],
        },
        {
          id: 1,
          text: "Где происходит синтез белка на матрице иРНК?",
          answers: [
            { text: "На рибосомах", correct: true },
            { text: "В вакуолях", correct: false },
            { text: "В клеточном центре", correct: false },
          ],
        },
        {
          id: 2,
          text: "Какая структура отделяет содержимое клетки от внешней среды?",
          answers: [
            { text: "Плазматическая мембрана", correct: true },
            { text: "Ядрышко", correct: false },
            { text: "Центриоль", correct: false },
          ],
        },
      ],
      test_type: "single_choice",
      settings: {
        shuffle_questions: false,
        shuffle_answers: false,
        passing_score: 100,
      },
    },
    settings: {
      difficulty: 1,
      time_limit: null,
      allow_hints: false,
      shuffle_questions: false,
      shuffle_answers: false,
    },
  });
  await createComplex(`${slugTest}_c`, "[VG] Test L1", [`${slugTest}_m/${slugTest}_t/t1`]);
  createdComplexes.push(`${slugTest}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugTest}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('[data-testui="choice-radio"]', { timeout: 10000 });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  const testBefore720 = path.join(OUT_DIR, "vg_test_l1_before_720.png");
  await page.screenshot({ path: testBefore720 });
  sensorRuns.push({
    screenId: "test_ui_l1_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  // Answer Q1 wrongly (2nd option), Q2 correctly (1st option), Q3 correctly (1st option), then check
  await page.locator('[data-testui="choice-radio"]').nth(1).click();
  await page.locator('[data-question-index="1"]').click();
  await page.waitForTimeout(120);
  await page.locator('[data-testui="choice-radio"]').nth(0).click();
  await page.locator('[data-question-index="2"]').click();
  await page.waitForTimeout(120);
  await page.locator('[data-testui="choice-radio"]').nth(0).click();
  await page.locator('[data-question-index="0"]').click();
  await page.waitForTimeout(120);
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(350);
  const testAfter720 = path.join(OUT_DIR, "vg_test_l1_after_720.png");
  await page.screenshot({ path: testAfter720 });
  sensorRuns.push({
    screenId: "test_ui_l1_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  const testAfter800 = path.join(OUT_DIR, "vg_test_l1_after_800.png");
  await page.screenshot({ path: testAfter800 });
  sensorRuns.push({
    screenId: "test_ui_l1_after",
    viewport: "1280x800",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  passports.push({
    screenId: "test_ui_l1",
    persona: "Школьник или студент, проходящий тест из 3 вопросов",
    primaryJob: "Ответить на вопросы, видеть прогресс по вопросам в сайдбаре и после проверки разобрать ошибки",
    usageContext: "Скриншоты TestUI (L1 single_choice, 3 вопроса) до ответа и после проверки с 1 ошибкой на 1280x720 и 1280x800",
    screenshots: [testBefore720, testAfter720, testAfter800],
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugTest}_c`);

  // ── Screen C2: OpenAnswerUI multi-question simultaneous (real editor fields: case_text, questions, keywords, reference_answer) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugOaSim = `${RUN_ID}_oasim`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugOaSim}_m`, `${slugOaSim}_t`);
  await saveTask(`${slugOaSim}_m`, `${slugOaSim}_t`, "t1", {
    id: "t1",
    type: "open_answer",
    meta: {
      task_schema_version: "1.2",
      name: "Разбор эксперимента с ферментом",
      module: `${slugOaSim}_m`,
      topic: `${slugOaSim}_t`,
      id: "t1",
    },
    content: {
      display_mode: "simultaneous",
      case_text: "В две пробирки с раствором крахмала добавили амилазу слюны. Первую пробирку выдержали при 37 °C, вторую прокипятили при 100 °C.",
      questions: [
        {
          id: "q1",
          question: "В какой пробирке произойдёт расщепление крахмала?",
          keywords: ["первой", "37"],
          reference_answer: "Расщепление крахмала произойдёт в первой пробирке при оптимальной температуре 37 °C.",
        },
        {
          id: "q2",
          question: "Почему реакция не пошла во второй пробирке?",
          keywords: ["денатурация", "белка"],
          reference_answer: "При кипячении произошла денатурация белка фермента, и он потерял активность.",
        },
      ],
    },
    settings: {
      difficulty: 1,
      time_limit: null,
      allow_hints: false,
    },
  });
  await createComplex(`${slugOaSim}_c`, "[VG] OpenAnswer Multi Sim", [`${slugOaSim}_m/${slugOaSim}_t/t1`]);
  createdComplexes.push(`${slugOaSim}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugOaSim}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('textarea[data-qid="q1"]', { timeout: 10000 });
  await page.evaluate(() => {
    document.querySelectorAll("textarea").forEach((el) => el.blur());
  });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  const oaSimBefore720 = path.join(OUT_DIR, "vg_oa_multi_sim_before_720.png");
  await page.screenshot({ path: oaSimBefore720 });
  sensorRuns.push({
    screenId: "open_answer_multi_sim_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  await page.locator('textarea[data-qid="q1"]').fill("В первой пробирке при 37 градусах.");
  await page.locator('textarea[data-qid="q2"]').fill("Фермент испортился от нагрева.");
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(350);
  const oaSimAfter720 = path.join(OUT_DIR, "vg_oa_multi_sim_after_720.png");
  await page.screenshot({ path: oaSimAfter720 });
  sensorRuns.push({
    screenId: "open_answer_multi_sim_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page, { allowVerticalScroll: true }),
    allowSensorsOnly: true,
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugOaSim}_c`);

  // ── Screen C3: OpenAnswerUI multi-question sequential (step-by-step reasoning) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugOaSeq = `${RUN_ID}_oaseq`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugOaSeq}_m`, `${slugOaSeq}_t`);
  await saveTask(`${slugOaSeq}_m`, `${slugOaSeq}_t`, "t1", {
    id: "t1",
    type: "open_answer",
    meta: {
      task_schema_version: "1.2",
      name: "Пошаговый разбор осмоса",
      module: `${slugOaSeq}_m`,
      topic: `${slugOaSeq}_t`,
      id: "t1",
    },
    content: {
      display_mode: "sequential",
      case_text: "Эритроциты поместили в гипертонический раствор хлорида натрия (3%).",
      questions: [
        {
          id: "q1",
          question: "В каком направлении будет двигаться вода через мембрану эритроцита?",
          keywords: ["из клетки"],
          reference_answer: "Вода выходит из клетки в более концентрированный наружный раствор.",
        },
        {
          id: "q2",
          question: "Как изменится форма эритроцита?",
          keywords: ["сморщится"],
          reference_answer: "Эритроцит потеряет воду и сморщится (плазмолиз).",
        },
      ],
    },
    settings: {
      difficulty: 1,
      time_limit: null,
      allow_hints: false,
    },
  });
  await createComplex(`${slugOaSeq}_c`, "[VG] OpenAnswer Multi Seq", [`${slugOaSeq}_m/${slugOaSeq}_t/t1`]);
  createdComplexes.push(`${slugOaSeq}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugOaSeq}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('textarea[data-qid="q1"]', { timeout: 10000 });
  await page.evaluate(() => {
    const ta = document.querySelector('textarea[data-qid="q1"]');
    if (ta) ta.blur();
  });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  const oaSeqStep1 = path.join(OUT_DIR, "vg_oa_multi_seq_step1_720.png");
  await page.screenshot({ path: oaSeqStep1 });
  sensorRuns.push({
    screenId: "open_answer_multi_seq_step1",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  await page.locator('textarea[data-qid="q1"]').fill("Вода выходит из клетки наружу.");
  await page.locator(".oa-next-step-btn").click();
  // Option A: step 1 is evaluated server-side via /task/check-step, locked, and shows feedback + reference
  await page.waitForSelector('[data-feedback-qid="q1"]:not(.hidden)', { timeout: 10000 });
  await page.waitForTimeout(250);
  const oaSeqStep1Checked = path.join(OUT_DIR, "vg_oa_multi_seq_step1_checked_720.png");
  await page.screenshot({ path: oaSeqStep1Checked });
  sensorRuns.push({
    screenId: "open_answer_multi_seq_step1_checked",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  // Advance to step 2
  await page.locator(".oa-next-step-btn").click();
  await page.waitForSelector('textarea[data-qid="q2"]', { timeout: 10000 });
  await page.evaluate(() => {
    const ta = document.querySelector('textarea[data-qid="q2"]');
    if (ta) ta.blur();
  });
  await page.waitForTimeout(250);
  const oaSeqStep2 = path.join(OUT_DIR, "vg_oa_multi_seq_step2_720.png");
  await page.screenshot({ path: oaSeqStep2 });
  sensorRuns.push({
    screenId: "open_answer_multi_seq_step2",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  // Fail step 2 to trigger partial retry in the deck, then advance to retry and verify Step 1 context
  await page.locator('textarea[data-qid="q2"]').fill("Эритроцит лопнет от избытка воды.");
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.locator("#next-task-btn").click();
  await page.waitForSelector('[data-openanswerui="retry-context-step"]', { timeout: 10000 });
  await page.waitForSelector('textarea[data-qid="q2"]', { timeout: 10000 });
  await page.evaluate(() => {
    const ta = document.querySelector('textarea[data-qid="q2"]');
    if (ta) ta.blur();
  });
  await page.waitForTimeout(250);
  const oaSeqRetry = path.join(OUT_DIR, "vg_oa_multi_seq_retry_720.png");
  await page.screenshot({ path: oaSeqRetry });
  sensorRuns.push({
    screenId: "open_answer_multi_seq_retry",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugOaSeq}_c`);

  // ── Screen D2: TestUI L2 (isOpenMode, typo PASS with seamless diff + rival term BLOCKED) ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugTestL2 = `${RUN_ID}_testl2`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugTestL2}_m`, `${slugTestL2}_t`);
  await saveTask(`${slugTestL2}_m`, `${slugTestL2}_t`, "t1", {
    id: "t1",
    type: "test",
    meta: {
      task_schema_version: "1.2",
      name: "Термины цитологии (L2)",
      module: `${slugTestL2}_m`,
      topic: `${slugTestL2}_t`,
      id: "t1",
    },
    content: {
      questions: [
        {
          id: 0,
          text: "Как называется процесс деления ядра соматической клетки?",
          answers: [
            { text: "Митоз", correct: true },
            { text: "Мейоз", correct: false },
          ],
        },
        {
          id: 1,
          text: "Как называется деление половых клеток с уменьшением набора хромосом вдвое?",
          answers: [
            { text: "Мейоз", correct: true },
            { text: "Митоз", correct: false },
          ],
        },
      ],
      test_type: "single_choice",
      requires_text_input: true,
      show_options: false,
      settings: {
        shuffle_questions: false,
        shuffle_answers: false,
        passing_score: 100,
      },
    },
    settings: {
      difficulty: 2,
      time_limit: null,
      allow_hints: false,
      shuffle_questions: false,
      shuffle_answers: false,
    },
  });
  await createComplex(`${slugTestL2}_c`, "[VG] Test L2", [`${slugTestL2}_m/${slugTestL2}_t/t1`], {
    max_iterations: 2,
    adaptive_difficulty: true,
  });
  createdComplexes.push(`${slugTestL2}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugTestL2}_c`, { start_iteration: 2 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector("#task-content textarea", { timeout: 10000 });
  await page.evaluate(() => {
    const ta = document.querySelector("#task-content textarea");
    if (ta) ta.blur();
  });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  const testL2Before720 = path.join(OUT_DIR, "vg_test_l2_before_720.png");
  await page.screenshot({ path: testL2Before720 });
  sensorRuns.push({
    screenId: "test_ui_l2_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  // Q1: 1-letter typo ("Митаз" -> "Митоз", accepted as typo with seamless diff)
  // Q2: rival term ("Митоз" instead of "Мейоз", blocked as incorrect!)
  await page.locator("#task-content textarea").fill("Митаз");
  await page.locator('[data-question-index="1"]').click();
  await page.waitForTimeout(120);
  await page.locator("#task-content textarea").fill("Митоз");
  await page.locator('[data-question-index="0"]').click();
  await page.waitForTimeout(120);
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(350);
  const testL2After720 = path.join(OUT_DIR, "vg_test_l2_after_720.png");
  await page.screenshot({ path: testL2After720 });
  sensorRuns.push({
    screenId: "test_ui_l2_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  // Switch to Q2 to verify rival-term rejection visually ("Митоз" rejected for "Мейоз")
  await page.locator('[data-question-index="1"]').click();
  await page.waitForTimeout(250);
  const testL2RivalAfter720 = path.join(OUT_DIR, "vg_test_l2_rival_after_720.png");
  await page.screenshot({ path: testL2RivalAfter720 });
  sensorRuns.push({
    screenId: "test_ui_l2_rival_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugTestL2}_c`);

  // ── Screen D3: TestUI L1 multiple_choice + real q.explanation ("Комментарий после ответа") ──
  registerRuntimeContext(BASE_URL, authorAuth);
  const slugTestMulti = `${RUN_ID}_testmc`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugTestMulti}_m`, `${slugTestMulti}_t`);
  await saveTask(`${slugTestMulti}_m`, `${slugTestMulti}_t`, "t1", {
    id: "t1",
    type: "test",
    meta: {
      task_schema_version: "1.2",
      name: "Двумембранные органеллы",
      module: `${slugTestMulti}_m`,
      topic: `${slugTestMulti}_t`,
      id: "t1",
    },
    content: {
      questions: [
        {
          id: 0,
          text: "Выберите все двумембранные органеллы растительной клетки:",
          answers: [
            { text: "Митохондрия", correct: true },
            { text: "Хлоропласт", correct: true },
            { text: "Рибосома", correct: false },
            { text: "Лизосома", correct: false },
          ],
          explanation: "Две мембраны имеют митохондрии и пластиды (хлоропласты); рибосома — немембранная органелла, лизосома — одномембранная.",
        },
        {
          id: 1,
          text: "Какие процессы происходят в ядре клетки?",
          answers: [
            { text: "Репликация ДНК", correct: true },
            { text: "Транскрипция иРНК", correct: true },
            { text: "Окислительное фосфорилирование", correct: false },
          ],
        },
      ],
      test_type: "multiple_choice",
      settings: {
        shuffle_questions: false,
        shuffle_answers: false,
        passing_score: 100,
      },
    },
    settings: {
      difficulty: 1,
      time_limit: null,
      allow_hints: false,
      shuffle_questions: false,
      shuffle_answers: false,
    },
  });
  await createComplex(`${slugTestMulti}_c`, "[VG] Test Multiple Choice", [`${slugTestMulti}_m/${slugTestMulti}_t/t1`]);
  createdComplexes.push(`${slugTestMulti}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugTestMulti}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('[data-testui="choice-checkbox"]', { timeout: 10000 });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  const testMultiBefore720 = path.join(OUT_DIR, "vg_test_multi_before_720.png");
  await page.screenshot({ path: testMultiBefore720 });
  sensorRuns.push({
    screenId: "test_ui_l1_multi_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  // Q1: choose 1st (correct) + 3rd (wrong), missing 2nd -> shows mixed review + q.explanation
  await page.locator('[data-testui="choice-checkbox"]').nth(0).click();
  await page.locator('[data-testui="choice-checkbox"]').nth(2).click();
  await page.locator('[data-question-index="1"]').click();
  await page.waitForTimeout(120);
  await page.locator('[data-testui="choice-checkbox"]').nth(0).click();
  await page.locator('[data-testui="choice-checkbox"]').nth(1).click();
  await page.locator('[data-question-index="0"]').click();
  await page.waitForTimeout(120);
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(350);
  const testMultiAfter720 = path.join(OUT_DIR, "vg_test_multi_after_720.png");
  await page.screenshot({ path: testMultiAfter720 });
  sensorRuns.push({
    screenId: "test_ui_l1_multi_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugTestMulti}_c`);

  // ── Screen D4: TestUI L1 image options (real uploaded SVG diagrams via /api/editor/upload-image) ──
  // Upload SVG assets under studentAuth (simulating a self-studying student owning their task assets)
  // so /api/assets/<id>/content returns 200 OK in hosted private-asset mode.
  registerRuntimeContext(BASE_URL, studentAuth);
  const slugTestImg = `${RUN_ID}_testimg`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  await ensureModuleTopic(`${slugTestImg}_m`, `${slugTestImg}_t`);
  const svgMito = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><!-- ${RUN_ID}-mito --><rect width="320" height="200" rx="16" fill="#f8fafc"/><ellipse cx="160" cy="100" rx="110" ry="56" fill="#fef3c7" stroke="#b45309" stroke-width="5"/><path d="M72 100 C95 62, 115 138, 138 100 C160 62, 182 138, 205 100 C225 68, 240 120, 248 100" fill="none" stroke="#92400e" stroke-width="4" stroke-linecap="round"/></svg>`;
  const svgChloro = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><!-- ${RUN_ID}-chloro --><rect width="320" height="200" rx="16" fill="#f8fafc"/><ellipse cx="160" cy="100" rx="112" ry="56" fill="#dcfce7" stroke="#15803d" stroke-width="5"/><rect x="95" y="76" width="36" height="12" rx="4" fill="#16a34a"/><rect x="95" y="92" width="36" height="12" rx="4" fill="#16a34a"/><rect x="95" y="108" width="36" height="12" rx="4" fill="#16a34a"/><rect x="188" y="76" width="36" height="12" rx="4" fill="#16a34a"/><rect x="188" y="92" width="36" height="12" rx="4" fill="#16a34a"/><rect x="188" y="108" width="36" height="12" rx="4" fill="#16a34a"/><line x1="131" y1="98" x2="188" y2="98" stroke="#15803d" stroke-width="4"/></svg>`;
  const svgNucleus = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><!-- ${RUN_ID}-nucleus --><rect width="320" height="200" rx="16" fill="#f8fafc"/><circle cx="160" cy="100" r="64" fill="#e0e7ff" stroke="#3730a3" stroke-width="5" stroke-dasharray="14 6"/><circle cx="174" cy="92" r="20" fill="#4f46e5"/></svg>`;
  const imgMito = await uploadEditorSvg(`${slugTestImg}_m`, `${slugTestImg}_t`, "t1", "mito.svg", svgMito);
  const imgChloro = await uploadEditorSvg(`${slugTestImg}_m`, `${slugTestImg}_t`, "t1", "chloro.svg", svgChloro);
  const imgNucleus = await uploadEditorSvg(`${slugTestImg}_m`, `${slugTestImg}_t`, "t1", "nucleus.svg", svgNucleus);
  registerRuntimeContext(BASE_URL, authorAuth);
  await ensureModuleTopic(`${slugTestImg}_m`, `${slugTestImg}_t`);
  await saveTask(`${slugTestImg}_m`, `${slugTestImg}_t`, "t1", {
    id: "t1",
    type: "test",
    meta: {
      task_schema_version: "1.2",
      name: "Органеллы на схеме",
      module: `${slugTestImg}_m`,
      topic: `${slugTestImg}_t`,
      id: "t1",
    },
    content: {
      questions: [
        {
          id: 0,
          text: "На какой схеме изображён хлоропласт?",
          answers: [
            { text: "Вариант 1", image_asset_id: imgMito.asset_id, image_asset_url: imgMito.asset_url, correct: false },
            { text: "Вариант 2", image_asset_id: imgChloro.asset_id, image_asset_url: imgChloro.asset_url, correct: true },
            { text: "Вариант 3", image_asset_id: imgNucleus.asset_id, image_asset_url: imgNucleus.asset_url, correct: false },
          ],
        },
      ],
      test_type: "single_choice",
      settings: {
        shuffle_questions: false,
        shuffle_answers: false,
        passing_score: 100,
      },
    },
    settings: {
      difficulty: 1,
      time_limit: null,
      allow_hints: false,
      shuffle_questions: false,
      shuffle_answers: false,
    },
  });
  await createComplex(`${slugTestImg}_c`, "[VG] Test Image Options", [`${slugTestImg}_m/${slugTestImg}_t/t1`]);
  createdComplexes.push(`${slugTestImg}_c`);

  registerRuntimeContext(BASE_URL, studentAuth);
  await startComplex(page, `${slugTestImg}_c`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForSelector('[data-testui="choice-radio"]', { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.mouse.move(0, 0);
  const testImgBefore720 = path.join(OUT_DIR, "vg_test_img_before_720.png");
  await page.screenshot({ path: testImgBefore720 });
  sensorRuns.push({
    screenId: "test_ui_l1_images_before",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });

  // Choose wrong image (1st), then check
  await page.locator('[data-testui="choice-radio"]').nth(0).click();
  await page.waitForTimeout(120);
  await page.locator("#check-answer-btn").click();
  await page.waitForSelector("#next-task-btn:not(.hidden)", { timeout: 10000 });
  await page.waitForTimeout(350);
  const testImgAfter720 = path.join(OUT_DIR, "vg_test_img_after_720.png");
  await page.screenshot({ path: testImgAfter720 });
  sensorRuns.push({
    screenId: "test_ui_l1_images_after",
    viewport: "1280x720",
    sensorReport: await runWholeRootSensors(page),
    allowSensorsOnly: true,
  });
  registerRuntimeContext(BASE_URL, authorAuth);
  await deleteComplexSafe(`${slugTestImg}_c`);

  const briefs = passports.map((passport) => ({
    screenId: passport.screenId,
    panel: buildPanelBriefs(passport, ["visual_critic", "student", "wildcard"]),
  }));

  const sensorVerdict = computeGateVerdict({
    runs: sensorRuns,
    uncoveredScope: [
      "В автоматическом запуске выполнены только DOM-сенсоры; отчёты слепой панели критиков формируются на следующем шаге по critic_briefs.json.",
      "Тёмная тема (dark) и тема light-b, а также мобильные разрешения (< 1024px) не проверялись.",
      "audit_current_screens.mjs покрывает SequenceUI (1/2/3+ уровней, bulky dock), MistakesUI (text_errors короткий/многоабзацный/длинный и text_choice), OpenAnswerUI (одиночный и многовопросный simultaneous/sequential) и TestUI (L1/L2/multi/images); ImageLabelUI, ClickUI, DrawUI, S3 и SequenceUI hierarchy проверяются отдельными раннерами audit_wave3b_screens.mjs и audit_hierarchy_screens.mjs.",
      "На двух прокручиваемых многострочных/многокарточных сценариях (mistakes_text_errors_huge_after и open_answer_multi_sim_after) допускается естественный вертикальный скролл документа (allowVerticalScroll: true при строгом запрете overflowX).",
    ],
  });

  fs.writeFileSync(path.join(OUT_DIR, "sensors_report.json"), JSON.stringify(sensorVerdict, null, 2), "utf8");
  fs.writeFileSync(path.join(OUT_DIR, "critic_briefs.json"), JSON.stringify(briefs, null, 2), "utf8");
  fs.writeFileSync(path.join(OUT_DIR, "sensors_registry.md"), formatRegistryMarkdown(sensorVerdict), "utf8");

  console.log(
    JSON.stringify(
      {
        outDir: OUT_DIR,
        sensorVerdictStatus: sensorVerdict.status,
        openBlockingCount: sensorVerdict.summary.openBlockingCount,
        findingsByScreen: sensorRuns.map((r) => ({
          screenId: r.screenId,
          viewport: r.viewport,
          findings: r.sensorReport.findings.map((f) => `${f.severity}:${f.id}`),
        })),
      },
      null,
      2
    )
  );
} finally {
  registerRuntimeContext(BASE_URL, authorAuth);
  for (const cid of createdComplexes) {
    await deleteComplexSafe(cid);
  }
  await browser.close();
}
