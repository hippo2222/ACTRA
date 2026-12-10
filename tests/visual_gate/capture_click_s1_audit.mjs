/**
 * Capture 4 interaction states of S1 ClickUI using tasks_export_2026-12-10.zip
 * and generate a self-contained HTML report with whole-root DOM sensor diagnostics.
 *
 * States captured at both 1280x800 and 1280x720 (ru, light-a):
 *   1. before_clicks    — before any user clicks
 *   2. after_few_clicks — after 3 clicks
 *   3. after_10_clicks  — after 10 clicks (8 hits + 2 misses; required_correct = 10)
 *   4. after_check      — after clicking "Проверить" (#check-answer-btn)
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
  await page.waitForTimeout(450);
  for (let i = 0; i < 4; i += 1) {
    const closeBtn = page
      .locator(
        '[data-onboarding-action="skip"], [data-onboarding-action="close"], [data-onboarding-action="dismiss"], .onboarding-tour-controls button:first-of-type'
      )
      .first();
    if ((await closeBtn.count()) > 0 && (await closeBtn.isVisible().catch(() => false))) {
      await closeBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(300);
    } else if ((await page.locator(".onboarding-tour-scrim.is-visible").count()) > 0) {
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(300);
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
  await page.waitForTimeout(400);
}

async function clickNormalizedOnImage(page, xNorm, yNorm) {
  const img = page
    .locator('#task-content img[data-clickui="image"], #task-content [data-clickui="canvas-stage"] img, #task-content img')
    .first();
  const box = await img.boundingBox();
  if (!box || box.width < 50 || box.height < 50) {
    throw new Error(`ClickUI image boundingBox unavailable: ${JSON.stringify(box)}`);
  }
  const px = box.x + box.width * xNorm;
  const py = box.y + box.height * yNorm;
  await page.mouse.click(px, py);
  await page.waitForTimeout(160);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildHtmlReport(manifest) {
  const viewports = ["1280x800", "1280x720"];
  const statesMeta = [
    {
      stateId: "01_before_clicks",
      title: "Состояние 1 · До кликов пользователя",
      subtitle: "Начальный экран задания S1 (0 кликов, 30 целевых областей, порог required_correct = 10)",
    },
    {
      stateId: "02_after_few_clicks",
      title: "Состояние 2 · После нескольких кликов (3 клика)",
      subtitle: "Пользователь поставил 3 отметки на костях кисти",
    },
    {
      stateId: "03_after_10_clicks",
      title: "Состояние 3 · После 10 кликов",
      subtitle: "Выполнено 10 кликов (8 попаданий в целевые кости + 2 промаха по фону)",
    },
    {
      stateId: "04_after_check",
      title: "Состояние 4 · После нажатия «Проверить»",
      subtitle: "Пост-проверочный экран разбора: попадания, промахи, пропущенные эталоны и итог",
    },
  ];

  // Inline PNGs as base64 data URIs so HTML report is 100% self-contained
  const imgDataByKey = {};
  for (const vp of viewports) {
    for (const st of statesMeta) {
      const entry = manifest.captures[vp]?.[st.stateId];
      if (entry && entry.screenshotPath && fs.existsSync(entry.screenshotPath)) {
        const b64 = fs.readFileSync(entry.screenshotPath).toString("base64");
        imgDataByKey[`${vp}:${st.stateId}`] = `data:image/png;base64,${b64}`;
      }
    }
  }

  function renderSensorsBlock(entry) {
    if (!entry || !entry.sensors) return '<div class="sensor-empty">Нет данных DOM-сенсоров</div>';
    const findings = entry.sensors.findings || [];
    const blockers = findings.filter((f) => f.severity === "Blocker").length;
    const majors = findings.filter((f) => f.severity === "Major").length;
    const minors = findings.filter((f) => f.severity !== "Blocker" && f.severity !== "Major").length;

    const badges = `
      <div class="sensor-summary">
        <span class="pill ${blockers > 0 ? "pill-blocker" : "pill-ok"}">Blocker: ${blockers}</span>
        <span class="pill ${majors > 0 ? "pill-major" : "pill-ok"}">Major: ${majors}</span>
        <span class="pill ${minors > 0 ? "pill-minor" : "pill-neutral"}">Minor/Info: ${minors}</span>
        <span class="pill pill-neutral">DOM-гейт: ${entry.sensors.passed ? "PASS" : "FAIL"}</span>
      </div>
    `;

    if (findings.length === 0) {
      return `${badges}<div class="sensor-clean">Автоматические DOM-сенсоры не зафиксировали нарушений.</div>`;
    }

    const items = findings
      .map(
        (f) => `
      <li class="finding-item sev-${escapeHtml((f.severity || "minor").toLowerCase())}">
        <span class="sev-tag">${escapeHtml(f.severity)}</span>
        <span class="sensor-name">${escapeHtml(f.sensor)}</span>
        <span class="sensor-zone">${escapeHtml(f.zone || "")}</span>
        <div class="sensor-msg">${escapeHtml(f.message)}</div>
      </li>`
      )
      .join("");

    return `${badges}<ul class="findings-list">${items}</ul>`;
  }

  const sectionsHtml = statesMeta
    .map((st, idx) => {
      const cap800 = manifest.captures["1280x800"]?.[st.stateId];
      const cap720 = manifest.captures["1280x720"]?.[st.stateId];
      const src800 = imgDataByKey[`1280x800:${st.stateId}`] || "";
      const src720 = imgDataByKey[`1280x720:${st.stateId}`] || "";
      return `
      <section class="state-card" id="state-${idx + 1}">
        <div class="state-header">
          <div>
            <h2>${escapeHtml(st.title)}</h2>
            <p class="state-sub">${escapeHtml(st.subtitle)}</p>
          </div>
          <div class="state-meta">
            <span>Снимков: 2 (1280×800, 1280×720)</span>
          </div>
        </div>

        <div class="vp-grid" data-view-mode="800">
          <div class="vp-pane vp-800">
            <div class="vp-label">1280 × 800 (Desktop Standard)</div>
            <div class="img-frame">
              <img src="${src800}" alt="${escapeHtml(st.title)} 1280x800" loading="lazy" onclick="openLightbox(this.src, '${escapeHtml(st.title)} · 1280×800')" />
            </div>
            <details class="sensor-details" open>
              <summary>Автоматические DOM-сенсоры (1280×800)</summary>
              ${renderSensorsBlock(cap800)}
            </details>
          </div>

          <div class="vp-pane vp-720">
            <div class="vp-label">1280 × 720 (Compact Laptop Fold)</div>
            <div class="img-frame">
              <img src="${src720}" alt="${escapeHtml(st.title)} 1280x720" loading="lazy" onclick="openLightbox(this.src, '${escapeHtml(st.title)} · 1280×720')" />
            </div>
            <details class="sensor-details">
              <summary>Автоматические DOM-сенсоры (1280×720)</summary>
              ${renderSensorsBlock(cap720)}
            </details>
          </div>
        </div>
      </section>
      `;
    })
    .join("\n");

  const clickPlanRows = (manifest.clickPlan || [])
    .map(
      (c, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(c.label)}</td>
        <td><span class="pill ${c.isHit ? "pill-ok" : "pill-major"}">${c.isHit ? "Попадание" : "Промах (фон)"}</span></td>
        <td><code>(${c.x}, ${c.y})</code></td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ACTRA S1 ClickUI — Отчёт состояний для визуального аудита</title>
  <style>
    :root {
      --bg: #f6f7f9;
      --surface: #ffffff;
      --surface-2: #f1f3f6;
      --border: #dde2ea;
      --text: #151922;
      --muted: #5a6475;
      --accent: #2563eb;
      --blocker-bg: #fee2e2;
      --blocker-fg: #991b1b;
      --major-bg: #ffedd5;
      --major-fg: #9a3412;
      --minor-bg: #e0f2fe;
      --minor-fg: #075985;
      --ok-bg: #dcfce7;
      --ok-fg: #166534;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .page-header {
      position: sticky;
      top: 0;
      z-index: 20;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
      padding: 14px 28px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .page-header h1 {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .header-sub {
      font-size: 13px;
      color: var(--muted);
      margin-top: 2px;
    }
    .controls {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .vp-btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.15s, border-color 0.15s;
    }
    .vp-btn:hover { background: var(--surface-2); }
    .vp-btn.active {
      background: var(--accent);
      color: #fff;
      border-color: var(--accent);
    }
    main {
      max-width: 1460px;
      margin: 0 auto;
      padding: 24px 28px 64px;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .meta-box {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
    }
    .meta-k { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
    .meta-v { font-size: 14px; font-weight: 600; margin-top: 4px; }
    .notice {
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #78350f;
      border-radius: 10px;
      padding: 12px 16px;
      font-size: 13px;
      margin-bottom: 24px;
    }
    .nav-strip {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 20px;
    }
    .nav-strip a {
      text-decoration: none;
      color: var(--text);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 13px;
      font-weight: 500;
    }
    .nav-strip a:hover { border-color: var(--accent); color: var(--accent); }
    .state-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px;
      margin-bottom: 26px;
    }
    .state-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 14px;
    }
    .state-header h2 { margin: 0; font-size: 17px; }
    .state-sub { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
    .state-meta { font-size: 12px; color: var(--muted); white-space: nowrap; }
    .vp-grid { display: grid; gap: 18px; }
    .vp-grid[data-view-mode="800"] { grid-template-columns: 1fr; }
    .vp-grid[data-view-mode="800"] .vp-720 { display: none; }
    .vp-grid[data-view-mode="720"] { grid-template-columns: 1fr; }
    .vp-grid[data-view-mode="720"] .vp-800 { display: none; }
    .vp-grid[data-view-mode="both"] { grid-template-columns: 1fr 1fr; }
    @media (max-width: 1100px) {
      .vp-grid[data-view-mode="both"] { grid-template-columns: 1fr; }
    }
    .vp-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .img-frame {
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      background: #0f172a;
    }
    .img-frame img {
      display: block;
      width: 100%;
      height: auto;
      cursor: zoom-in;
    }
    .sensor-details {
      margin-top: 12px;
      background: var(--surface-2);
      border-radius: 10px;
      padding: 10px 14px;
    }
    .sensor-details summary {
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
    }
    .sensor-summary {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin: 10px 0 8px;
    }
    .pill {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
    }
    .pill-blocker { background: var(--blocker-bg); color: var(--blocker-fg); }
    .pill-major { background: var(--major-bg); color: var(--major-fg); }
    .pill-minor { background: var(--minor-bg); color: var(--minor-fg); }
    .pill-ok { background: var(--ok-bg); color: var(--ok-fg); }
    .pill-neutral { background: #e2e8f0; color: #334155; }
    .sensor-clean { font-size: 13px; color: var(--ok-fg); }
    .findings-list {
      list-style: none;
      padding: 0;
      margin: 8px 0 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .finding-item {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 4px solid #94a3b8;
      border-radius: 8px;
      padding: 8px 12px;
      font-size: 13px;
    }
    .finding-item.sev-blocker { border-left-color: #dc2626; }
    .finding-item.sev-major { border-left-color: #ea580c; }
    .finding-item.sev-minor { border-left-color: #0284c7; }
    .sev-tag { font-weight: 700; margin-right: 8px; }
    .sensor-name { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted); margin-right: 8px; }
    .sensor-zone { font-size: 12px; color: var(--muted); }
    .sensor-msg { margin-top: 4px; color: var(--text); }
    .aux-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px;
      margin-top: 24px;
    }
    .aux-card h3 { margin: 0 0 10px; font-size: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid var(--border); }
    th { color: var(--muted); font-weight: 600; font-size: 12px; text-transform: uppercase; }
    .lightbox {
      position: fixed;
      inset: 0;
      background: rgba(10, 14, 22, 0.92);
      z-index: 100;
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .lightbox.open { display: flex; }
    .lightbox-title { color: #f8fafc; font-size: 14px; font-weight: 600; margin-bottom: 12px; }
    .lightbox img { max-width: 96vw; max-height: 86vh; border-radius: 8px; box-shadow: 0 20px 50px rgba(0,0,0,0.5); }
    .lightbox-close {
      position: absolute;
      top: 16px;
      right: 22px;
      background: rgba(255,255,255,0.14);
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 8px 14px;
      font-size: 14px;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <header class="page-header">
    <div>
      <h1>ACTRA · S1 ClickUI — Скриншоты состояний для визуального аудита</h1>
      <div class="header-sub">Задание: «${escapeHtml(manifest.taskName)}» (${escapeHtml(manifest.sourceZip)}) · Локаль: ru · Тема: light-a</div>
    </div>
    <div class="controls">
      <button class="vp-btn active" data-vp="800" onclick="setVp('800')">1280×800</button>
      <button class="vp-btn" data-vp="720" onclick="setVp('720')">1280×720</button>
      <button class="vp-btn" data-vp="both" onclick="setVp('both')">Оба рядом</button>
    </div>
  </header>

  <main>
    <div class="meta-grid">
      <div class="meta-box">
        <div class="meta-k">Формулировка задания</div>
        <div class="meta-v">${escapeHtml(manifest.prompt)}</div>
      </div>
      <div class="meta-box">
        <div class="meta-k">Разметка</div>
        <div class="meta-v">${manifest.annotationCount} полигонов · порог: ${manifest.requiredCorrect}</div>
      </div>
      <div class="meta-box">
        <div class="meta-k">Сценарий кликов</div>
        <div class="meta-v">0 → 3 → 10 кликов (8 попаданий, 2 промаха) → Проверить</div>
      </div>
      <div class="meta-box">
        <div class="meta-k">Дата генерации</div>
        <div class="meta-v">${escapeHtml(manifest.generatedAt)}</div>
      </div>
    </div>

    <div class="notice">
      <strong>Примечание по изображению:</strong> архив <code>${escapeHtml(manifest.sourceZip)}</code> (6 КБ) содержит только <code>task.json</code> со ссылкой на внешний S3-ассет (<code>${escapeHtml(manifest.originalImageRef)}</code>) без бинарного файла изображения. Для точного 1:1 воспроизведения геометрии всех 30 полигонов (<code>1200×1560</code>) сгенерирована синтетическая рентгенограмма-силуэт костей кисти по реальным координатам из <code>task.json</code>.
    </div>

    <nav class="nav-strip">
      <a href="#state-1">1. До кликов</a>
      <a href="#state-2">2. После 3 кликов</a>
      <a href="#state-3">3. После 10 кликов</a>
      <a href="#state-4">4. После «Проверить»</a>
      <a href="#click-plan">Таблица кликов</a>
      <a href="#not-covered">Не покрыто гейтом</a>
    </nav>

    ${sectionsHtml}

    <section class="aux-card" id="click-plan">
      <h3>План воспроизведённых кликов</h3>
      <table>
        <thead>
          <tr><th>#</th><th>Целевая область</th><th>Тип</th><th>Координаты (px, 1200×1560)</th></tr>
        </thead>
        <tbody>
          ${clickPlanRows}
        </tbody>
      </table>
    </section>

    <section class="aux-card" id="not-covered">
      <h3>Не покрыто гейтом (П5)</h3>
      <ul>
        <li>Тёмная тема (<code>dark-a</code> / <code>dark-b</code>) и альтернативная светлая тема (<code>light-b</code>).</li>
        <li>Локали <code>en</code> и <code>uk</code>.</li>
        <li>Уровни сложности L2 (клик + подпись) и L3 (обводка контура) — снят только базовый режим S1 Stage 1 (L1).</li>
        <li>Оригинальный растровый файл рентгенограммы из S3 (<code>${escapeHtml(manifest.originalImageRef)}</code>) — заменён 1:1 силуэтом по координатам 30 полигонов.</li>
        <li>Независимый слепой аудит субагентами (П2/П3) ещё не запущен — отчёт подготовлен как базовый стенд для последующего аудита.</li>
      </ul>
    </section>
  </main>

  <div class="lightbox" id="lightbox" onclick="closeLightbox(event)">
    <button class="lightbox-close" onclick="closeLightbox()">Закрыть (Esc)</button>
    <div class="lightbox-title" id="lightbox-title"></div>
    <img id="lightbox-img" src="" alt="" />
  </div>

  <script>
    function setVp(mode) {
      document.querySelectorAll('.vp-grid').forEach(g => g.setAttribute('data-view-mode', mode));
      document.querySelectorAll('.vp-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-vp') === mode));
    }
    function openLightbox(src, title) {
      document.getElementById('lightbox-img').src = src;
      document.getElementById('lightbox-title').textContent = title;
      document.getElementById('lightbox').classList.add('open');
    }
    function closeLightbox(e) {
      if (!e || e.target.id === 'lightbox' || e.target.classList.contains('lightbox-close')) {
        document.getElementById('lightbox').classList.remove('open');
      }
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeLightbox();
    });
  </script>
</body>
</html>`;
}

async function run() {
  if (!fs.existsSync(FIXTURE_PATH)) {
    throw new Error(`Missing prepared fixture: ${FIXTURE_PATH}. Run prepare_click_demo_fixture.py first.`);
  }
  const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf-8"));
  const runSuffix = Date.now().toString(36).slice(-6);
  const modName = `vg_click_audit_${runSuffix}`;
  const topName = `kist_${runSuffix}`;
  const taskId = `click_hand_${runSuffix}`;
  const complexId = `vg_cx_click_s1_${runSuffix}`;

  // 1. Seed module, topic, task, complex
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
      description: "S1 ClickUI 4-state visual audit",
      tasks: [taskRef],
      chains: [[taskRef]],
      settings: {
        max_iterations: 1,
        adaptive_difficulty: false,
        escalation_on_success: false,
        error_pool_enabled: false,
        smart_retry_max_copies_per_task: 0,
        smart_retry_training_control_enabled: false,
      },
      created_via: "manual_editor",
    }),
  });

  const manifest = {
    generatedAt: new Date().toISOString(),
    sourceZip: fixture.sourceZip,
    originalImageRef: fixture.originalImageRef,
    taskName: fixture.taskName,
    prompt: fixture.prompt,
    annotationCount: fixture.annotationCount,
    requiredCorrect: fixture.requiredCorrect,
    clickPlan: fixture.clickPlan,
    captures: {},
  };

  const browser = await chromium.launch({ headless: true });

  try {
    const viewports = [
      { key: "1280x800", width: 1280, height: 800 },
      { key: "1280x720", width: 1280, height: 720 },
    ];

    for (const vp of viewports) {
      manifest.captures[vp.key] = {};
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      const page = await context.newPage();

      // Start fresh S1 session for each viewport
      const startRes = await apiJson(`/api/session/${encodeURIComponent(complexId)}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true, start_iteration: 1 }),
      });
      const sessionId = startRes.session_id || startRes.session?.session_id || startRes.id;

      await page.goto(`${BASE_URL}/session/${encodeURIComponent(sessionId)}`, {
        waitUntil: "networkidle",
      });
      await dismissOnboarding(page);
      await page.evaluate(async () => {
        if (window.i18n && typeof window.i18n.setLang === "function") {
          await window.i18n.setLang("ru");
        }
        document.documentElement.setAttribute("data-theme", "light-a");
        document.documentElement.classList.remove("dark");
      });
      await waitForClickStageReady(page);

      async function captureState(stateKey) {
        const pngPath = path.join(OUT_DIR, `${stateKey}_${vp.key}.png`);
        await page.screenshot({ path: pngPath, fullPage: false });
        const sensors = await runWholeRootSensors(page, { allowVerticalScroll: false });
        manifest.captures[vp.key][stateKey] = {
          screenshotPath: pngPath,
          sensors,
        };
        const b = sensors.findings.filter((f) => f.severity === "Blocker").length;
        const m = sensors.findings.filter((f) => f.severity === "Major").length;
        console.log(`[${vp.key}] ${stateKey}: saved ${path.basename(pngPath)} | sensors Blocker=${b}, Major=${m}, Total=${sensors.findings.length}`);
      }

      // State 1: before clicks
      await captureState("01_before_clicks");

      // State 2: after 3 clicks
      for (let i = 0; i < 3; i += 1) {
        const pt = fixture.clickPlan[i];
        await clickNormalizedOnImage(page, pt.xNorm, pt.yNorm);
      }
      await page.waitForTimeout(250);
      await captureState("02_after_few_clicks");

      // State 3: after 10 clicks (remaining 7 clicks)
      for (let i = 3; i < 10; i += 1) {
        const pt = fixture.clickPlan[i];
        await clickNormalizedOnImage(page, pt.xNorm, pt.yNorm);
      }
      await page.waitForTimeout(300);
      await captureState("03_after_10_clicks");

      // State 4: after pressing "Проверить"
      const checkBtn = page.locator("#check-answer-btn");
      await checkBtn.waitFor({ state: "visible", timeout: 10000 });
      await checkBtn.click();
      await page.waitForTimeout(600);
      await captureState("04_after_check");

      await context.close();
    }
  } finally {
    await browser.close();
    // Clean up temporary complex
    await fetch(`${BASE_URL}/api/complexes/${encodeURIComponent(complexId)}`, { method: "DELETE" }).catch(() => {});
  }

  const manifestPath = path.join(OUT_DIR, "capture_manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");

  const htmlPath = path.join(OUT_DIR, "click_s1_states_report.html");
  fs.writeFileSync(htmlPath, buildHtmlReport(manifest), "utf-8");
  console.log(`\nHTML report written to: ${htmlPath}`);
}

run().catch((err) => {
  console.error("Capture failed:", err);
  process.exit(1);
});
