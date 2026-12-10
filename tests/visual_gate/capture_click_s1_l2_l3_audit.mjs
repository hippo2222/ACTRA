/**
 * Capture S1 ClickUI L2 (click + label) and L3 (outline + label) states
 * using the same demo hand-bones fixture (30 polygons, required_correct = 10)
 * at both 1280x800 and 1280x720 (ru, light-a).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runWholeRootSensors } from "./whole_root_sensors.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate", "click_s1_audit");
fs.mkdirSync(OUT_DIR, { recursive: true });

const BASE_URL = process.env.ACTRA_BASE_URL || "http://127.0.0.1:8000";
const FIXTURE_PATH = path.join(OUT_DIR, "fixture_prepared.json");

const { chromium } = await import(
  pathToFileURL(path.join(REPO_ROOT, "node_modules/playwright/index.mjs")).href
);

async function apiJson(urlPath, options = {}) {
  const res = await fetch(`${BASE_URL}${urlPath}`, options);
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${urlPath}: ${text.slice(0, 300)}`);
  }
  return data;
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
      await page.waitForTimeout(250);
    } else if ((await page.locator(".onboarding-tour-scrim.is-visible").count()) > 0) {
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(250);
    } else {
      break;
    }
  }
}

async function waitForClickStageReady(page) {
  await page.waitForSelector("#task-content", { timeout: 15000 });
  await page.waitForFunction(
    () => {
      const imgs = Array.from(document.querySelectorAll("#task-content img"));
      return imgs.some((img) => img.complete && img.naturalWidth > 100 && img.getBoundingClientRect().width > 100);
    },
    { timeout: 15000 }
  );
  await page.waitForTimeout(450);
}

async function getStageImgBox(page) {
  const img = page
    .locator('#task-content img[data-clickui="image"], #task-content [data-clickui="canvas-stage"] img, #task-content img')
    .first();
  const box = await img.boundingBox();
  if (!box || box.width < 50 || box.height < 50) {
    throw new Error(`ClickUI image boundingBox unavailable: ${JSON.stringify(box)}`);
  }
  return box;
}

async function clickNormalizedOnImage(page, xNorm, yNorm) {
  const box = await getStageImgBox(page);
  await page.mouse.click(box.x + box.width * xNorm, box.y + box.height * yNorm);
  await page.waitForTimeout(160);
}

async function drawPolygonOnImage(page, points, imgW, imgH) {
  const box = await getStageImgBox(page);
  if (!Array.isArray(points) || points.length < 3) return;
  const screenPts = points.map(([x, y]) => [
    box.x + box.width * (x / imgW),
    box.y + box.height * (y / imgH),
  ]);
  // Close loop
  screenPts.push(screenPts[0]);
  await page.mouse.move(screenPts[0][0], screenPts[0][1]);
  await page.mouse.down();
  for (let i = 1; i < screenPts.length; i += 1) {
    await page.mouse.move(screenPts[i][0], screenPts[i][1], { steps: 3 });
  }
  await page.mouse.up();
  await page.waitForTimeout(260);
}

async function fillLastLabelInput(page, value) {
  const inputs = page.locator('[data-clickui="labels-section"] input[type="text"], #task-content input[type="text"]');
  const cnt = await inputs.count();
  if (cnt > 0) {
    const target = inputs.nth(cnt - 1);
    await target.scrollIntoViewIfNeeded().catch(() => {});
    await target.fill(value);
    await page.waitForTimeout(100);
  }
}

async function run() {
  if (!fs.existsSync(FIXTURE_PATH)) {
    throw new Error(`Missing prepared fixture: ${FIXTURE_PATH}`);
  }
  const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf-8"));
  const annotations = fixture.taskPayload.content.annotations || [];
  const imgW = fixture.syntheticImageWidth || 1200;
  const imgH = fixture.syntheticImageHeight || 1560;

  const runSuffix = Date.now().toString(36).slice(-6);
  const modName = `vg_click_l23_${runSuffix}`;
  const topName = `kist_${runSuffix}`;
  const taskId = `click_hand_l23_${runSuffix}`;
  const complexId = `vg_cx_click_l23_${runSuffix}`;

  const modRes = await apiJson("/api/editor/module/new", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: modName }),
  });
  const actualModId = modRes.module_id || modRes.id || modName;

  const topRes = await apiJson("/api/editor/topic/new", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ module_id: actualModId, name: topName }),
  });
  const actualTopId = topRes.topic_id || topRes.id || topName;

  const taskPayload = {
    id: taskId,
    type: "click",
    meta: {
      ...(fixture.taskPayload.meta || {}),
      id: taskId,
      name: fixture.taskName,
      full_name: fixture.taskName,
      module: actualModId,
      module_id: actualModId,
      topic: actualTopId,
      topic_id: actualTopId,
    },
    content: fixture.taskPayload.content,
  };

  await apiJson(
    `/api/editor/task/${encodeURIComponent(actualModId)}/${encodeURIComponent(actualTopId)}/${encodeURIComponent(taskId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(taskPayload),
    }
  );

  const taskRef = `${actualModId}/${actualTopId}/${taskId}`;
  await apiJson("/api/complexes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: complexId,
      name: fixture.taskName,
      description: "S1 ClickUI L2 & L3 visual audit",
      tasks: [taskRef],
      chains: [[taskRef]],
      settings: {
        max_iterations: 3,
        adaptive_difficulty: true,
        escalation_on_success: false,
        error_pool_enabled: false,
        smart_retry_max_copies_per_task: 0,
        smart_retry_training_control_enabled: false,
      },
      created_via: "manual_editor",
    }),
  });

  const l23Manifest = {
    generatedAt: new Date().toISOString(),
    captures: { "1280x800": {}, "1280x720": {} },
  };

  const browser = await chromium.launch({ headless: true });

  try {
    const viewports = [
      { key: "1280x800", width: 1280, height: 800 },
      { key: "1280x720", width: 1280, height: 720 },
    ];

    for (const vp of viewports) {
      // ===================== LEVEL 2 (Click + Label) =====================
      {
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const page = await context.newPage();

        const startRes = await apiJson(`/api/session/${encodeURIComponent(complexId)}/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: true, start_iteration: 2 }),
        });
        const sessionId = startRes.session_id || startRes.session?.session_id || startRes.id;

        await page.goto(`${BASE_URL}/session/${encodeURIComponent(sessionId)}`, { waitUntil: "networkidle" });
        await dismissOnboarding(page);
        await page.evaluate(async () => {
          if (window.i18n && typeof window.i18n.setLang === "function") await window.i18n.setLang("ru");
          document.documentElement.setAttribute("data-theme", "light-a");
          document.documentElement.classList.remove("dark");
        });
        await waitForClickStageReady(page);

        async function cap(stateId) {
          const pngPath = path.join(OUT_DIR, `${stateId}_${vp.key}.png`);
          await page.screenshot({ path: pngPath, fullPage: false });
          const sensors = await runWholeRootSensors(page, { allowVerticalScroll: false });
          l23Manifest.captures[vp.key][stateId] = { screenshotPath: pngPath, sensors };
          const b = sensors.findings.filter((f) => f.severity === "Blocker").length;
          const m = sensors.findings.filter((f) => f.severity === "Major").length;
          console.log(`[${vp.key}] ${stateId}: saved | Blocker=${b}, Major=${m}, Total=${sensors.findings.length}`);
        }

        // L2 State 1: before clicks
        await cap("l2_01_before_clicks");

        // L2 State 2: after 3 clicks (2 right labels + 1 wrong label)
        for (let i = 0; i < 3; i += 1) {
          const pt = fixture.clickPlan[i];
          await clickNormalizedOnImage(page, pt.xNorm, pt.yNorm);
          const text = i === 2 ? "Проксимальная фаланга 5 пальца" : pt.label;
          await fillLastLabelInput(page, text);
        }
        await page.waitForTimeout(250);
        await cap("l2_02_after_3_clicks");

        // L2 State 3: after 10 clicks (remaining 7 clicks: 5 hits + 2 misses)
        for (let i = 3; i < 10; i += 1) {
          const pt = fixture.clickPlan[i];
          await clickNormalizedOnImage(page, pt.xNorm, pt.yNorm);
          if (pt.isHit && i !== 7) {
            await fillLastLabelInput(page, pt.label);
          } else if (pt.isHit && i === 7) {
            await fillLastLabelInput(page, "Средняя фаланга 5 пальца");
          } else if (!pt.isHit) {
            await fillLastLabelInput(page, "Гороховидная кость");
          }
        }
        await page.waitForTimeout(300);
        await cap("l2_03_after_10_clicks");

        // L2 State 4: after Check
        await page.locator("#check-answer-btn").click();
        await page.waitForTimeout(650);
        await cap("l2_04_after_check");

        await context.close();
      }

      // ===================== LEVEL 3 (Outline + Label) =====================
      {
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const page = await context.newPage();

        const startRes = await apiJson(`/api/session/${encodeURIComponent(complexId)}/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: true, start_iteration: 3 }),
        });
        const sessionId = startRes.session_id || startRes.session?.session_id || startRes.id;

        await page.goto(`${BASE_URL}/session/${encodeURIComponent(sessionId)}`, { waitUntil: "networkidle" });
        await dismissOnboarding(page);
        await page.evaluate(async () => {
          if (window.i18n && typeof window.i18n.setLang === "function") await window.i18n.setLang("ru");
          document.documentElement.setAttribute("data-theme", "light-a");
          document.documentElement.classList.remove("dark");
        });
        await waitForClickStageReady(page);

        async function cap(stateId) {
          const pngPath = path.join(OUT_DIR, `${stateId}_${vp.key}.png`);
          await page.screenshot({ path: pngPath, fullPage: false });
          const sensors = await runWholeRootSensors(page, { allowVerticalScroll: false });
          l23Manifest.captures[vp.key][stateId] = { screenshotPath: pngPath, sensors };
          const b = sensors.findings.filter((f) => f.severity === "Blocker").length;
          const m = sensors.findings.filter((f) => f.severity === "Major").length;
          console.log(`[${vp.key}] ${stateId}: saved | Blocker=${b}, Major=${m}, Total=${sensors.findings.length}`);
        }

        // L3 State 1: before draw
        await cap("l3_01_before_draw");

        // L3 State 2: draw 3 bone outlines + fill labels (2 right + 1 wrong)
        const outlineIndices = [0, 2, 5];
        for (let k = 0; k < outlineIndices.length; k += 1) {
          const ann = annotations[outlineIndices[k]];
          await drawPolygonOnImage(page, ann.points, imgW, imgH);
          const labelVal = k === 2 ? "Первая пястная" : ann.label;
          await fillLastLabelInput(page, labelVal);
        }
        await page.waitForTimeout(300);
        await cap("l3_02_after_3_outlines");

        // L3 State 3: after Check
        await page.locator("#check-answer-btn").click();
        await page.waitForTimeout(650);
        await cap("l3_03_after_check");

        await context.close();
      }
    }
  } finally {
    await browser.close();
    await fetch(`${BASE_URL}/api/complexes/${encodeURIComponent(complexId)}`, { method: "DELETE" }).catch(() => {});
  }

  const outPath = path.join(OUT_DIR, "capture_l2_l3_manifest.json");
  fs.writeFileSync(outPath, JSON.stringify(l23Manifest, null, 2), "utf-8");
  console.log(`\nL2 & L3 capture manifest written to: ${outPath}`);
}

run().catch((err) => {
  console.error("L2/L3 capture failed:", err);
  process.exit(1);
});
