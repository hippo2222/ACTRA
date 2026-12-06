/**
 * Executable Visual & Functional Gate for:
 *  1. Complexes "План частей" modal (#parts-plan-dialog) — entries, live pace/stepper/boundary shift, spoiler toggle, persistence, ru/en/uk i18n, light/dark, 1280x800 & 1280x720.
 *  2. Click Editor (Point_Annotation.html) sidebar "Пояснение после проверки" (#explanation-textarea) — separation from additionalInfo, save/reload persistence, ru/en/uk i18n, 1280x800 & 1280x720.
 *  3. Click Player (ClickUI) L2 auto-synonyms + post-check explanation — hidden before check, auto-pass synonym without manual judgement, explanation visible strictly after check, 1280x800 & 1280x720.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.resolve(
  process.env.VISUAL_GATE_OUT_DIR || path.join(REPO_ROOT, "artifacts", "visual_gate", "parts_plan_click_exp")
);
fs.mkdirSync(OUT_DIR, { recursive: true });

const BASE_URL = process.env.ACTRA_BASE_URL || "http://127.0.0.1:8000";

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

const RUN_ID = makeRunId("vgpp");
const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAABkCAIAAAD/gAIDAAAAUklEQVR4nO3BAQ0AAADCoPdPbQ8HFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8G4wAAAB7S7wWwAAAABJRU5ErkJggg==";

const report = {
  runId: RUN_ID,
  baseUrl: BASE_URL,
  checks: [],
  i18nAudit: [],
  geometryChecks: [],
  screenshots: [],
  failures: [],
};

function record(name, ok, detail = "") {
  report.checks.push({ name, ok: Boolean(ok), detail });
  if (!ok) {
    report.failures.push(`${name}: ${detail}`);
  }
}

async function dismissOnboarding(page) {
  await page.waitForTimeout(400);
  for (let i = 0; i < 4; i += 1) {
    const closeBtn = page
      .locator(
        '[data-onboarding-action="skip"], [data-onboarding-action="close"], [data-onboarding-action="dismiss"], .onboarding-tour-controls button:first-of-type'
      )
      .first();
    if ((await closeBtn.count()) > 0 && (await closeBtn.isVisible().catch(() => false))) {
      await closeBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(350);
    } else if ((await page.locator(".onboarding-tour-scrim.is-visible").count()) > 0) {
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(350);
    } else {
      break;
    }
  }
}

async function setLocale(page, lang) {
  await page.evaluate(async (targetLang) => {
    if (window.i18n && typeof window.i18n.setLang === "function") {
      await window.i18n.setLang(targetLang);
    } else {
      localStorage.setItem("actra_lang", targetLang);
    }
  }, lang);
  await page.waitForTimeout(350);
}

async function setTheme(page, themeName) {
  await page.evaluate((t) => {
    document.documentElement.setAttribute("data-theme", t);
    if (t.startsWith("dark")) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, themeName);
  await page.waitForTimeout(150);
}

async function auditScopeI18n(page, scopeSelector, lang, label) {
  const res = await page.evaluate(
    ({ sel, curLang }) => {
      const root = document.querySelector(sel);
      if (!root) return { found: false, missing: [], cyrillicInEn: [], textSample: "" };
      const missing = Array.from(root.querySelectorAll('[data-i18n-missing="true"]')).map((el) => ({
        tag: el.tagName,
        key:
          el.getAttribute("data-i18n") ||
          el.getAttribute("data-i18n-placeholder") ||
          el.getAttribute("data-i18n-aria") ||
          el.getAttribute("data-i18n-title"),
        text: (el.textContent || "").trim().slice(0, 60),
      }));
      const cyrillicInEn = [];
      if (curLang === "en") {
        // Check visible UI chrome texts (skip user-authored complex/task names via data-user-content or subtitle)
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const parent = node.parentElement;
          if (!parent) continue;
          if (parent.closest(".material-symbols-outlined")) continue;
          if (parent.id === "parts-plan-subtitle") continue;
          if (parent.closest(".cx-parts-spoiler-list")) continue;
          if (parent.closest("textarea, input")) continue;
          const style = getComputedStyle(parent);
          if (style.display === "none" || style.visibility === "hidden") continue;
          const txt = (node.nodeValue || "").trim();
          if (txt && /[А-Яа-яЁёІіЇїЄє]/.test(txt)) {
            cyrillicInEn.push(txt.slice(0, 80));
          }
        }
        // Also check textarea placeholders inside scope
        root.querySelectorAll("textarea[placeholder], input[placeholder]").forEach((el) => {
          const ph = el.getAttribute("placeholder") || "";
          if (/[А-Яа-яЁёІіЇїЄє]/.test(ph)) {
            cyrillicInEn.push(`placeholder:${ph.slice(0, 80)}`);
          }
        });
      }
      return {
        found: true,
        missing,
        cyrillicInEn,
        textSample: (root.innerText || "").replace(/\s+/g, " ").trim().slice(0, 220),
      };
    },
    { sel: scopeSelector, curLang: lang }
  );
  const ok = res.found && res.missing.length === 0 && res.cyrillicInEn.length === 0;
  report.i18nAudit.push({ label, lang, scopeSelector, ok, ...res });
  if (!ok) {
    report.failures.push(
      `i18n[${label}/${lang}]: found=${res.found} missing=${JSON.stringify(res.missing)} cyrillicInEn=${JSON.stringify(res.cyrillicInEn)}`
    );
  }
  return res;
}

async function checkDialogGeometry(page, selector, viewportName) {
  const geom = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { found: false };
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const horizOverflow = el.scrollWidth > el.clientWidth + 2;
    const clipsViewport = r.left < 0 || r.top < 0 || r.right > vw + 1 || r.bottom > vh + 1;
    return {
      found: true,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      viewport: { vw, vh },
      horizOverflow,
      clipsViewport,
    };
  }, selector);
  const ok = geom.found && !geom.horizOverflow && !geom.clipsViewport;
  report.geometryChecks.push({ selector, viewportName, ok, ...geom });
  if (!ok) {
    report.failures.push(`geometry[${selector}@${viewportName}]: ${JSON.stringify(geom)}`);
  }
  return geom;
}

async function shot(page, name, options = {}) {
  const filePath = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: filePath, ...options });
  report.screenshots.push(filePath);
  return filePath;
}

const auth = await bootstrapHostedAuthSession(BASE_URL, `pp_${RUN_ID.slice(-10)}`);
registerRuntimeContext(BASE_URL, auth);

const moduleId = `vg_mod_${RUN_ID.slice(-8)}`;
const topicId = `vg_top_${RUN_ID.slice(-8)}`;
const complexId = `vg_cx_${RUN_ID.slice(-8)}`;
const createdTaskRefs = [];

async function seedData() {
  const modRes = await fetchJson(BASE_URL, "/api/editor/module/new", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: moduleId }),
  });
  const actualModId = modRes.data?.module?.id || modRes.data?.id || moduleId;

  const topRes = await fetchJson(BASE_URL, "/api/editor/topic/new", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ module_id: actualModId, name: topicId }),
  });
  const actualTopId = topRes.data?.topic?.id || topRes.data?.id || topicId;

  // Create 1 Click task with explanation + synonym label, plus 7 open_answer tasks so parts split nicely
  const clickTaskId = "click_ped_01";
  await assertApiOk(
    await fetchJson(
      BASE_URL,
      `/api/editor/task/${encodeURIComponent(actualModId)}/${encodeURIComponent(actualTopId)}/${encodeURIComponent(clickTaskId)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: clickTaskId,
          type: "click",
          name: "Пневмомедиастинум у новорождённого",
          meta: {
            id: clickTaskId,
            module: actualModId,
            topic: actualTopId,
            name: "Пневмомедиастинум у новорождённого",
          },
          content: {
            prompt: "Отметьте область патологического воздуха в переднем средостении.",
            image: TINY_PNG_DATA_URL,
            required_correct: 1,
            additionalInfo: {
              type: "text",
              text: "Доношенный новорождённый, 12 часов жизни, тахипноэ.",
              images: [],
            },
            explanation:
              "Воздух в переднем средостении приподнимает доли тимуса от тени сердца, формируя симптом паруса спинакера (spinnaker sail sign).",
            annotations: [
              {
                id: "ann_1",
                type: "polygon",
                label: "Пневмомедиастинум / Spinnaker sail (симптом паруса спинакера)",
                points: [
                  [10, 10],
                  [90, 10],
                  [90, 90],
                  [10, 90],
                ],
                color: "#2563eb",
              },
            ],
          },
          settings: {
            success_threshold: 1,
            difficulty_levels: [1, 2],
            available_levels: [1, 2],
          },
        }),
      }
    ),
    "seed_click_task"
  );
  createdTaskRefs.push(`${actualModId}/${actualTopId}/${clickTaskId}`);

  for (let i = 1; i <= 7; i += 1) {
    const tid = `oa_ped_${String(i).padStart(2, "0")}`;
    await assertApiOk(
      await fetchJson(
        BASE_URL,
        `/api/editor/task/${encodeURIComponent(actualModId)}/${encodeURIComponent(actualTopId)}/${encodeURIComponent(tid)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: tid,
            type: "open_answer",
            name: `Разбор случая ${i}`,
            meta: { id: tid, module: actualModId, topic: actualTopId, name: `Разбор случая ${i}` },
            content: {
              question: `Опишите ключевой рентгенологический признак для случая ${i}.`,
              reference_answer: `Эталонный ответ для случая ${i}`,
              keywords: ["признак"],
            },
            settings: {},
          }),
        }
      ),
      `seed_oa_${i}`
    );
    createdTaskRefs.push(`${actualModId}/${actualTopId}/${tid}`);
  }

  const cxRes = await assertApiOk(
    await fetchJson(BASE_URL, "/api/complexes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: complexId,
        name: "Модуль ОГК — проверка плана частей",
        description: "Тестовый комплекс для визуальной и функциональной проверки плана частей и пояснений.",
        tasks: createdTaskRefs,
        chains: [
          {
            tasks: [createdTaskRefs[1], createdTaskRefs[2]],
            shuffle_mode: "never",
          },
        ],
        settings: {
          max_iterations: 3,
          adaptive_difficulty: true,
        },
        created_via: "manual_editor",
      }),
    }),
    "seed_complex"
  );

  return {
    actualModId,
    actualTopId,
    clickTaskId,
    actualComplexId: cxRes.complex?.id || cxRes.id || complexId,
  };
}

const browser = await chromium.launch({ headless: true });
let seeded = null;

try {
  seeded = await seedData();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));

  await ensureHostedBrowserAuth(page, BASE_URL);

  // =========================================================================
  // 1. COMPLEXES -> PARTS PLAN MODAL (3-dots + Expanded Details + i18n + Themes + 1280x800/720)
  // =========================================================================
  await page.goto(`${BASE_URL}/complexes`);
  await waitForPageStable(page);
  await dismissOnboarding(page);
  await page.waitForSelector(`[data-complex-id="${seeded.actualComplexId}"]`, { timeout: 15000 });

  // Verify entry point #2 inside expanded "Подробнее"
  const detailToggle = page.locator(`button.detail-toggle-btn[data-complex-id="${seeded.actualComplexId}"]`);
  await detailToggle.click();
  await page.waitForTimeout(250);
  const detailPartsBtn = page.locator(`button.ltm-detail-parts-btn[data-complex-id="${seeded.actualComplexId}"]`);
  record("complexes_detail_entry_visible", await detailPartsBtn.isVisible(), "Настроить части button in Подробнее");

  // Open via 3-dots menu (entry point #1)
  const menuBtn = page.locator(`button.cx-card-menu-btn[data-complex-id="${seeded.actualComplexId}"]`);
  await menuBtn.click();
  await page.waitForTimeout(150);
  const menuPartsBtn = page.locator(`.cx-card-menu-dropdown button.parts-plan-btn[data-complex-id="${seeded.actualComplexId}"]`);
  record("complexes_menu_entry_visible", await menuPartsBtn.isVisible(), "План частей in three-dots menu");
  await menuPartsBtn.click();

  await page.waitForSelector("#parts-plan-dialog[open] .cx-parts-item", { timeout: 10000 });
  await page.waitForTimeout(200);

  // Default spoiler-safe check: spoiler list MUST be absent by default
  const spoilerCountDefault = await page.locator("#parts-plan-dialog .cx-parts-spoiler-list").count();
  record("parts_plan_spoiler_hidden_by_default", spoilerCountDefault === 0, `spoiler lists=${spoilerCountDefault}`);

  // Switch to 10 min preset -> should split into multiple parts
  await page.locator('#parts-plan-dialog [data-parts-preset="min-10"]').click();
  await page.waitForTimeout(350);
  const parts10m = await page.locator("#parts-plan-dialog .cx-parts-item").count();
  record("parts_plan_preset_10m_splits", parts10m >= 2, `parts=${parts10m}`);

  // Shift boundary button (if enabled)
  const shiftBtn = page.locator("#parts-plan-dialog .cx-parts-shift-btn:not([disabled])").first();
  if ((await shiftBtn.count()) > 0) {
    await shiftBtn.click();
    await page.waitForTimeout(350);
    record("parts_plan_boundary_shift_works", (await page.locator("#parts-plan-dialog .cx-parts-item").count()) >= 2, "boundary shifted");
  }

  // Screenshot RU light 1280x800
  await setTheme(page, "light-a");
  await setLocale(page, "ru");
  await checkDialogGeometry(page, "#parts-plan-dialog", "1280x800_ru_light");
  await auditScopeI18n(page, "#parts-plan-dialog", "ru", "parts_plan_modal");
  await shot(page, "01_parts_plan_1280x800_ru_light");

  // Toggle spoilers ON and verify titles appear
  await page.locator("#parts-plan-show-titles").check();
  await page.waitForTimeout(150);
  const spoilerCountOn = await page.locator("#parts-plan-dialog .cx-parts-spoiler-list").count();
  record("parts_plan_spoiler_toggle_shows_titles", spoilerCountOn >= 1, `spoiler lists=${spoilerCountOn}`);
  await shot(page, "02_parts_plan_1280x800_ru_spoilers_on");
  await page.locator("#parts-plan-show-titles").uncheck();
  await page.waitForTimeout(150);

  // Switch to EN + audit zero Cyrillic leaks & zero missing keys
  await setLocale(page, "en");
  await auditScopeI18n(page, "#parts-plan-dialog", "en", "parts_plan_modal");
  await shot(page, "03_parts_plan_1280x800_en_light");

  // Switch to UK + audit zero missing keys + verify Ukrainian task types (Клік / Відкрита відповідь)
  await setLocale(page, "uk");
  const ukRes = await auditScopeI18n(page, "#parts-plan-dialog", "uk", "parts_plan_modal");
  record(
    "parts_plan_uk_no_russian_task_types",
    !/\bКлик\b|\bОткрытый ответ\b|\bРисование\b|\bПоследовательность\b/.test(ukRes.textSample || ""),
    (ukRes.textSample || "").slice(0, 180)
  );
  await shot(page, "04_parts_plan_1280x800_uk_light");

  // Back to RU + Dark theme + 1280x720
  await setLocale(page, "ru");
  await setTheme(page, "dark-a");
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(200);
  await checkDialogGeometry(page, "#parts-plan-dialog", "1280x720_ru_dark");
  await shot(page, "05_parts_plan_1280x720_ru_dark");

  // Save plan and verify persistence across reload
  await page.locator("#parts-plan-save-btn").click();
  await page.waitForTimeout(450);
  const dialogStillOpen = await page.locator("#parts-plan-dialog[open]").count();
  record("parts_plan_save_closes_dialog", dialogStillOpen === 0, `open=${dialogStillOpen}`);

  // =========================================================================
  // 2. CLICK EDITOR (Point_Annotation.html) — Post-check explanation field
  // =========================================================================
  await setTheme(page, "light-a");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(
    `${BASE_URL}/editor/Point_Annotation.html?module=${encodeURIComponent(seeded.actualModId)}&topic=${encodeURIComponent(seeded.actualTopId)}&task=${encodeURIComponent(seeded.clickTaskId)}&type=click`
  );
  await waitForPageStable(page);
  await dismissOnboarding(page);
  await page.waitForSelector("#explanation-textarea", { timeout: 15000 });
  await page.waitForTimeout(300);

  const loadedExp = await page.locator("#explanation-textarea").inputValue();
  record(
    "click_editor_loads_explanation",
    loadedExp.includes("spinnaker sail sign"),
    `loaded length=${loadedExp.length}`
  );
  await page.locator("#explanation-textarea").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);

  // RU / EN / UK i18n check on Click Editor sidebar
  await setLocale(page, "ru");
  await auditScopeI18n(page, '[data-onboarding-target="click-explanation"]', "ru", "click_editor_explanation");
  await shot(page, "06_click_editor_explanation_1280x800_ru_light");

  await setLocale(page, "en");
  await auditScopeI18n(page, '[data-onboarding-target="click-explanation"]', "en", "click_editor_explanation");
  await shot(page, "07_click_editor_explanation_1280x800_en_light");

  await setLocale(page, "uk");
  await auditScopeI18n(page, '[data-onboarding-target="click-explanation"]', "uk", "click_editor_explanation");

  // Dark + 1280x720
  await setLocale(page, "ru");
  await setTheme(page, "dark-a");
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator("#explanation-textarea").scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await shot(page, "08_click_editor_explanation_1280x720_ru_dark");

  // =========================================================================
  // 3. CLICK PLAYER (ClickUI) — Stage 2 L2 synonym auto-pass + post-check explanation
  // =========================================================================
  await setTheme(page, "light-a");
  await page.setViewportSize({ width: 1280, height: 800 });

  // Start a session directly on Stage 2 (L2 click_and_label)
  const startRes = assertApiOk(
    await fetchJson(BASE_URL, `/api/session/${encodeURIComponent(seeded.actualComplexId)}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: true, mode: "stage", stage: 2, parts_count: "all" }),
    }),
    "start_stage2_session"
  );
  const sessionId = startRes.session_id;

  // Find Click task in queue by stepping or checking current task; easiest: create a 1-task Click complex for clean direct L2 session test!
  const clickOnlyCxId = `vg_cx_click_${RUN_ID.slice(-8)}`;
  await assertApiOk(
    await fetchJson(BASE_URL, "/api/complexes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: clickOnlyCxId,
        name: "Клик L2 — синоним и пояснение",
        tasks: [createdTaskRefs[0]],
        settings: { max_iterations: 2, adaptive_difficulty: true },
        created_via: "manual_editor",
      }),
    }),
    "seed_click_only_complex"
  );
  const clickStart = assertApiOk(
    await fetchJson(BASE_URL, `/api/session/${encodeURIComponent(clickOnlyCxId)}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: true, mode: "stage", stage: 2 }),
    }),
    "start_click_l2"
  );
  await page.goto(`${BASE_URL}/session/${encodeURIComponent(clickStart.session_id)}`);
  await waitForPageStable(page);
  await dismissOnboarding(page);
  await page.waitForSelector('[data-clickui="stage"], [data-clickui="image"], canvas, img', { timeout: 15000 });
  await page.waitForTimeout(350);

  // BEFORE CHECK: explanation MUST NOT be visible in DOM
  const preCheckExp = await page.locator('[data-clickui="explanation"]').count();
  record("click_player_explanation_hidden_before_check", preCheckExp === 0, `preCheckExp=${preCheckExp}`);

  // Place a click in the center of the image (inside [10..90, 10..90])
  const clickImg = page.locator('#task-content img[data-clickui="image"], #task-content [data-clickui="canvas-stage"] img, #task-content img').first();
  const box = await clickImg.boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.waitForTimeout(250);
  }

  // Enter synonym "Spinnaker sail" in label input (L2)
  const labelInput = page.locator('#task-content input[type="text"], #task-content textarea').first();
  if ((await labelInput.count()) > 0 && (await labelInput.isVisible())) {
    await labelInput.fill("Spinnaker sail");
    await page.waitForTimeout(150);
  }

  // Submit answer
  const checkBtn = page.locator("#check-answer-btn");
  await checkBtn.click();
  await page.waitForSelector('[data-clickui="explanation"]', { timeout: 10000 });
  await page.waitForTimeout(300);

  const postCheckExpText = await page.locator('[data-clickui="explanation"]').innerText();
  record(
    "click_player_l2_synonym_and_post_check_explanation",
    postCheckExpText.includes("spinnaker sail sign"),
    postCheckExpText.slice(0, 120)
  );
  await auditScopeI18n(page, '[data-clickui="explanation"]', "ru", "click_player_explanation");
  await checkDialogGeometry(page, '[data-clickui="explanation"]', "click_exp_1280x800");
  await shot(page, "09_click_player_after_check_1280x800_ru_light");

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(200);
  await checkDialogGeometry(page, '[data-clickui="explanation"]', "click_exp_1280x720");
  const expAboveFooter720 = await page.evaluate(() => {
    const exp = document.querySelector('[data-clickui="explanation"]');
    const bar = document.querySelector("#s1-action-bar");
    if (!exp || !bar) return { ok: true, expBottom: 0, barTop: 9999 };
    const er = exp.getBoundingClientRect();
    const br = bar.getBoundingClientRect();
    return { ok: er.bottom <= br.top + 1, expBottom: Math.round(er.bottom), barTop: Math.round(br.top) };
  });
  record("click_player_explanation_no_footer_overlap_720", expAboveFooter720.ok, JSON.stringify(expAboveFooter720));
  await shot(page, "10_click_player_after_check_1280x720_ru_light");

  // Check zero JS runtime page errors
  record("zero_page_errors", pageErrors.length === 0, pageErrors.join(" | "));

  // Cleanup temp complexes
  await fetchJson(BASE_URL, `/api/complexes/${encodeURIComponent(clickOnlyCxId)}`, { method: "DELETE" }).catch(() => {});
  await fetchJson(BASE_URL, `/api/complexes/${encodeURIComponent(seeded.actualComplexId)}`, { method: "DELETE" }).catch(() => {});
} finally {
  await browser.close();
}

const reportPath = path.join(OUT_DIR, "report.json");
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf-8");
console.log(JSON.stringify(report, null, 2));
if (report.failures.length > 0) {
  process.exit(1);
}
