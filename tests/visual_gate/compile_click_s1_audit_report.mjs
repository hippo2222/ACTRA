/**
 * Compiles computable gate verdict (Principle P4) and generates the full
 * self-contained HTML Independent Visual Audit Report for S1 ClickUI.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeGateVerdict } from "./verdict.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const AUDIT_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate", "click_s1_audit");

const MANIFEST_PATH = path.join(AUDIT_DIR, "capture_manifest.json");
const REPORTS_PATH = path.join(AUDIT_DIR, "critic_reports.json");
const VERDICT_PATH = path.join(AUDIT_DIR, "verdict.json");
const OUT_HTML = path.join(AUDIT_DIR, "click_s1_audit_report.html");

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf-8"));
const criticEntries = JSON.parse(fs.readFileSync(REPORTS_PATH, "utf-8"));

const UNCOVERED_SCOPE = [
  "Тёмные темы (dark-a / dark-b) и альтернативная светлая тема (light-b).",
  "Локали en и uk (проверена только локаль ru).",
  "Уровни сложности L2 (клик + текстовая подпись) и L3 (обводка контура) — аудит сфокусирован на базовом режиме S1 Stage 1 (L1).",
  "Оригинальное растровое изображение из S3 (заменено 1:1 синтетической рентгенограммой по координатам 30 полигонов из tasks_export_2026-12-10.zip).",
  "Интерактивные состояния наведения (hover-подсветка контура), зум/пан и модальное окно полноэкранного просмотра.",
];

// Build runs array for verdict.mjs
const runs = criticEntries.map((entry) => {
  const vpKey = entry.viewport === "1280x800_and_1280x720" ? "1280x800" : entry.viewport;
  const sensorFallback = manifest.captures?.[vpKey]?.["04_after_check"]?.sensors || { findings: [] };
  return {
    screenId: entry.report.screenId,
    viewport: entry.viewport,
    sensorReport: sensorFallback,
    criticReports: [entry.report],
    resolutions: {},
  };
});

const verdict = computeGateVerdict({
  runs,
  uncoveredScope: UNCOVERED_SCOPE,
});

fs.writeFileSync(VERDICT_PATH, JSON.stringify(verdict, null, 2), "utf-8");

const PROBLEM_CLUSTERS = [
  {
    id: "C1",
    priority: "P0 · Blocker",
    sevClass: "blocker",
    title: "Коллапс списка «Цели для поиска» и бесполезный блок «Ваши действия» до проверки",
    consensus: "5 из 5 критиков фазы кликов + главная претензия пользователя",
    states: "Состояния 2 и 3 (после 1..10 кликов, 1280×800 и 1280×720)",
    skills: [
      "actra-visual-audit (Инвариант 1 · Dead Surface Tax, Вопрос 1 · Primary Job vs. Space Allocation)",
      "universal-design-principles (SNR, Progressive Disclosure, Ockham's Razor)",
      "ux-ui-agent-skills (Screen Economy)",
    ],
    problem:
      "После первого же клика в правой колонке появляется карточка «Ваши действия», отнимающая ~45% высоты сайдбара. Список «Цели для поиска» сжимается с 5–6 строк до 2 строк (из 30 целей!), теряя обзор анатомических структур в самый момент работы. При этом «Ваши действия» до нажатия «Проверить» несут нулевой сигнал: на каждый клик тратится 3 строки заглушек («Ожидает проверки» + «Интерпретация появится после проверки.»), из 10 кликов виден только «Клик 1», список не автоскроллится, а при переходе с 3 к 10 кликам правая колонка вообще не меняется.",
    direction:
      "Убрать/не показывать карточку «Ваши действия» до нажатия «Проверить» (всю высоту правой колонки отдать списку «Цели для поиска»). В шапке «Цели для поиска» показывать компактный счётчик прогресса (например, «Отмечено: 3 · Целей: 30 · Порог: 10»), а для удаления/отмены последнего клика достаточно кнопки Undo на тулбаре (и клика/крестика по самому пину).",
  },
  {
    id: "C2",
    priority: "P0 · Major",
    sevClass: "major",
    title: "Семиотический конфликт и спойлер цвета: одинаковые цветные кружки для разных сущностей",
    consensus: "Все 6 из 6 независимых критиков",
    states: "Состояния 2, 3 и 4 (до и после проверки)",
    skills: [
      "actra-visual-audit (Инвариант 6 · Semiotic Disambiguation)",
      "universal-design-principles (Color, Consistency, Mental Models)",
      "fixing-accessibility (WCAG 1.4.1 — Use of Color)",
    ],
    problem:
      "Один и тот же паттерн (цветной кружок с белой цифрой) кодирует две разные нумерации: в списке справа — номера целей (1..30), а на снимке — порядок кликов пользователя (1..10). Причём ещё ДО проверки пин на снимке мгновенно окрашивается в цвет «совпавшей» цели (клик №2 получает фиолетовый цвет цели №3, клик №3 — малиновый цвет цели №6), что одновременно: (а) спойлерит попадание до проверки, (б) создаёт прямое противоречие «цифра 2 фиолетовая, но в списке 2 — голубая», (в) заставляет гадать, нужно ли кликать строго по порядку 1→2→3.",
    direction:
      "До проверки все пользовательские пины на снимке должны быть единого нейтрального акцентного цвета (например, нейтральный индиго/графит с чёткой белой цифрой клика) — без спойлера цвета цели. В списке «Цели для поиска» на L1 не использовать «радугу» цветов, конфликтующую с кликами (достаточно аккуратной нейтральной нумерации или компактного списка с чек-индикацией только ПОСЛЕ проверки).",
  },
  {
    id: "C3",
    priority: "P0 · Major",
    sevClass: "major",
    title: "Сломанное сопоставление после проверки: «Эталон» без номеров, конфликт цветов попаданий и промахов",
    consensus: "Все 3 из 3 критиков пост-проверки (student, visual_critic, methodist)",
    states: "Состояние 4 (после «Проверить»)",
    skills: [
      "actra-visual-audit (Инвариант 6 · Semiotic Disambiguation, Инвариант 4 · Proximity)",
      "universal-design-principles (Feedback Loop, Signal-to-Noise)",
      "fixing-accessibility (WCAG 1.4.1)",
    ],
    problem:
      "1) На снимке «Эталон» 30 контуров раскрашены повторяющимися цветами вообще без номеров, а их цвета не совпадают с кружками в списке «Цели задания (Эталон)» (цель №4 в списке красная, на схеме бирюзовая) — студент не может найти на схеме 22 пропущенные кости. 2) На снимке «Ваш ответ» верный пин №7 оранжевый, как и ошибочные лишние клики №9 и №10, а маленький белый крестик «×» налезает на цифру «0» в числе «10». 3) На чёрном фоне «Эталона» видны паразитные цветные точки.",
    direction:
      "Ввести строгую семантическую палитру после проверки: попадания — зелёный (с галочкой/зелёной обводкой), лишние промахи — красный (с отдельным неперекрывающим маркером «×» или формой ромба/креста), пропущенные эталоны — янтарный/синий с читаемыми номерами/подсветкой по наведению и клику по строке разбора. Синхронизировать цвета/номера списка разбора с «Эталоном» (или подсвечивать нужный контур при клике/hover по карточке).",
  },
  {
    id: "C4",
    priority: "P1 · Major",
    sevClass: "major",
    title: "Скрытый скролл, жёсткая обрезка и раздутые карточки разбора (вкладка «Все» вместо «Ошибки»)",
    consensus: "Все 6 из 6 независимых критиков",
    states: "Все 4 состояния, критично на 1280×720",
    skills: [
      "ux-ui-agent-skills (Anti-Overflow & Screen Economy)",
      "better-layout (Density & Scroll Affordance)",
      "actra-visual-audit (Инвариант 5 · Content-Driven Geometry)",
    ],
    problem:
      "1) Во всех списках правой колонки нижний элемент обрезается «ножом» прямо по буквам и кружкам без видимого скроллбара и без нижнего fade-индикатора. 2) После проверки карточки «Разбора ответа» раздуты на 3 строки (название + отдельно бейдж «✓ Найдена» + отдельно «Засчитано кликом №1»), из-за чего на 1280×720 помещается лишь 2,5 карточки из 32. 3) При наличии ошибок по умолчанию открыта вкладка «Все (32)», и весь видимый экран занят зелёными «Найдена», пряча 24 ошибки и 2 лишних клика. 4) Число «32» во вкладке не объясняет, откуда оно при «30 целях».",
    direction:
      "Сделать строки списка компактными (1–1.5 строки, бейдж статуса справа в одну линию с названием — поместится 7–10 пунктов вместо 2–3), добавить явный тонкий скроллбар + мягкий нижний градиент при overflow. При наличии ошибок по умолчанию открывать вкладку «Ошибки» (с группировкой: «Лишние клики (2)» и «Пропущено (22)»), а счётчики сделать прозрачными.",
  },
  {
    id: "C5",
    priority: "P1 · Major / Minor",
    sevClass: "major",
    title: "Отсутствие прогресса до проверки, скрытый порог и неочевидность правил",
    consensus: "4 из 6 критиков",
    states: "Состояния 1, 2 и 3 (до проверки)",
    skills: [
      "universal-design-principles (Feedback Loop, Affordance, Mental Models)",
      "better-writing (Actionable Microcopy)",
    ],
    problem:
      "До нажатия «Проверить» студент нигде не видит, сколько всего целей (30), сколько отметок он уже поставил (0 / 3 / 10) и какой порог зачёта (10) — о пороге и числе 30 он узнаёт только постфактум. Кнопка «Проверить» при 0 кликов выглядит так же активно, как при 10. Из пронумерованного списка неясно, важен ли порядок кликов (пояснение спрятано под свёрнутой «Подсказкой по отметке»).",
    direction:
      "Вынести в компактный хедер правой панели живой счётчик: «Отмечено: X · Целей: 30 · Порог: 10» и короткую однострочную подсказку «Кликайте по структурам в любом порядке» (без многословного туториала). Делать кнопку «Проверить» визуально приглушённой/disabled при 0 кликов.",
  },
  {
    id: "C6",
    priority: "P2 · Minor",
    sevClass: "minor",
    title: "Грамматический брак склонений, пустая верхняя полоса «← К списку» и дублирование статусов",
    consensus: "Все 6 из 6 критиков",
    states: "Все 4 состояния",
    skills: [
      "better-writing (Pluralization & Concise UI Copy)",
      "actra-visual-audit (Инвариант 1 · Dead Surface Tax, Инвариант 7)",
    ],
    problem:
      "1) Сломана русская плюрализация в пост-проверочных заголовках: «10 клика» (нужно «10 кликов») и «30 контура» (нужно «30 контуров»). 2) Верхняя белая карточка-полоса растянута на всю ширину экрана ради одной ссылки «← К списку» (~90% пустоты), съедая вертикальную высоту на 1280×720. 3) После проверки «Цели: 8/30» дублируется в левой шапке и в нижнем футере, при этом формулировка самого задания пропадает.",
    direction:
      "Исправить плюрализацию через корректную русскую/украинскую/английскую форму (`1 клик / 2 клика / 5 кликов`, `1 контур / 2 контура / 5 контуров`). Убрать дублирование «Цели: 8 из 30» и встроить компактный контекст задания (название/прогресс) в верхнюю строку либо уменьшить её высоту.",
  },
];

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function imgDataUri(fileName) {
  const full = path.join(AUDIT_DIR, fileName);
  if (!fs.existsSync(full)) return "";
  return `data:image/png;base64,${fs.readFileSync(full).toString("base64")}`;
}

const statesList = [
  {
    id: "01_before_clicks",
    title: "Состояние 1 · До кликов",
    caption: "0 отметок, 30 целевых костей (порог 10)",
    img800: imgDataUri("01_before_clicks_1280x800.png"),
    img720: imgDataUri("01_before_clicks_1280x720.png"),
  },
  {
    id: "02_after_few_clicks",
    title: "Состояние 2 · После 3 кликов",
    caption: "Появляется «Ваши действия», список целей сжимается до 2 строк",
    img800: imgDataUri("02_after_few_clicks_1280x800.png"),
    img720: imgDataUri("02_after_few_clicks_1280x720.png"),
  },
  {
    id: "03_after_10_clicks",
    title: "Состояние 3 · После 10 кликов",
    caption: "8 попаданий + 2 промаха; правая колонка не изменилась ни на пиксель",
    img800: imgDataUri("03_after_10_clicks_1280x800.png"),
    img720: imgDataUri("03_after_10_clicks_1280x720.png"),
  },
  {
    id: "04_after_check",
    title: "Состояние 4 · После «Проверить»",
    caption: "Сравнение «Ваш ответ» / «Эталон» и панель «Разбор ответа»",
    img800: imgDataUri("04_after_check_1280x800.png"),
    img720: imgDataUri("04_after_check_1280x720.png"),
  },
];

const blockersCount = verdict.registry.filter((r) => r.severity === "Blocker").length;
const majorsCount = verdict.registry.filter((r) => r.severity === "Major").length;
const minorsCount = verdict.registry.filter((r) => r.severity === "Minor").length;

const ROLE_LABELS = {
  student: "Самообучающийся студент",
  visual_critic: "Визуальный критик",
  wildcard: "Непредвзятый критик (Wildcard)",
  methodist: "Методист самообучения",
};

const clustersHtml = PROBLEM_CLUSTERS.map(
  (c) => `
  <article class="cluster-card sev-${c.sevClass}">
    <div class="cluster-top">
      <div class="cluster-id-wrap">
        <span class="badge badge-${c.sevClass}">${escapeHtml(c.id)} · ${escapeHtml(c.priority)}</span>
        <span class="consensus-tag">${escapeHtml(c.consensus)}</span>
      </div>
      <div class="cluster-states">${escapeHtml(c.states)}</div>
    </div>
    <h3>${escapeHtml(c.title)}</h3>
    <div class="skill-chips">
      ${c.skills.map((s) => `<span class="skill-chip">${escapeHtml(s)}</span>`).join("")}
    </div>
    <div class="cluster-body">
      <div class="cluster-col">
        <div class="col-label">Что сломано (факты аудита)</div>
        <p>${escapeHtml(c.problem)}</p>
      </div>
      <div class="cluster-col col-fix">
        <div class="col-label">Направление исправления</div>
        <p>${escapeHtml(c.direction)}</p>
      </div>
    </div>
  </article>
`
).join("\n");

const statesHtml = statesList
  .map(
    (s, idx) => `
  <section class="state-block" id="st-${idx + 1}">
    <div class="state-head">
      <h3>${escapeHtml(s.title)}</h3>
      <span>${escapeHtml(s.caption)}</span>
    </div>
    <div class="vp-grid" data-view-mode="800">
      <div class="vp-pane vp-800">
        <div class="vp-tag">1280 × 800</div>
        <img src="${s.img800}" alt="${escapeHtml(s.title)} 1280x800" loading="lazy" onclick="openLightbox(this.src, '${escapeHtml(s.title)} · 1280×800')" />
      </div>
      <div class="vp-pane vp-720">
        <div class="vp-tag">1280 × 720</div>
        <img src="${s.img720}" alt="${escapeHtml(s.title)} 1280x720" loading="lazy" onclick="openLightbox(this.src, '${escapeHtml(s.title)} · 1280×720')" />
      </div>
    </div>
  </section>
`
  )
  .join("\n");

const verbatimHtml = criticEntries
  .map((entry) => {
    const r = entry.report;
    const roleTitle = ROLE_LABELS[r.role] || r.role;
    const bCount = r.findings.filter((f) => f.severity === "Blocker").length;
    const mCount = r.findings.filter((f) => f.severity === "Major").length;
    const minCount = r.findings.filter((f) => f.severity === "Minor").length;
    return `
    <details class="critic-card">
      <summary>
        <div class="critic-sum-left">
          <strong>${escapeHtml(roleTitle)}</strong>
          <span class="critic-screen">${escapeHtml(r.screenId)} · ${escapeHtml(entry.viewport)}</span>
        </div>
        <div class="critic-sum-right">
          ${bCount > 0 ? `<span class="badge badge-blocker">Blocker: ${bCount}</span>` : ""}
          ${mCount > 0 ? `<span class="badge badge-major">Major: ${mCount}</span>` : ""}
          ${minCount > 0 ? `<span class="badge badge-minor">Minor: ${minCount}</span>` : ""}
        </div>
      </summary>
      <div class="critic-content">
        <div class="obs-box">
          <h4>Шаг 1 · Живое прохождение (Describe-First)</h4>
          <p><strong>Своими словами:</strong> ${escapeHtml(r.observations.screenRequestInOwnWords)}</p>
          <p><strong>Порядок взгляда:</strong> ${escapeHtml((r.observations.eyeOrder || []).join(" → "))}</p>
          <p><strong>Визуальная физика:</strong> ${escapeHtml(r.observations.visualPhysicsNotes)}</p>
          <div class="friction-wrap">
            <strong>Точки трения:</strong>
            <ul>${(r.observations.walkthroughFriction || []).map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
          </div>
        </div>
        <h4>Шаг 2 · Замечания (${r.findings.length})</h4>
        <div class="findings-grid">
          ${r.findings
            .map(
              (f) => `
            <div class="f-item sev-${escapeHtml((f.severity || "minor").toLowerCase())}">
              <div class="f-head">
                <span class="badge badge-${escapeHtml((f.severity || "minor").toLowerCase())}">${escapeHtml(f.severity)}</span>
                <span class="f-zone">${escapeHtml(f.zone)}</span>
              </div>
              <p class="f-issue">${escapeHtml(f.issue)}</p>
              <p class="f-jtbd"><strong>Влияние на JTBD:</strong> ${escapeHtml(f.whyItHurtsJTBD)}</p>
            </div>`
            )
            .join("")}
        </div>
      </div>
    </details>`;
  })
  .join("\n");

const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ACTRA S1 ClickUI — Независимый визуальный аудит (П1–П5)</title>
  <style>
    :root {
      --bg: #f5f7fa;
      --surface: #ffffff;
      --surface-2: #f1f4f9;
      --border: #dce2ec;
      --text: #141923;
      --muted: #556072;
      --accent: #2563eb;
      --blocker: #dc2626;
      --blocker-bg: #fee2e2;
      --blocker-fg: #991b1b;
      --major: #ea580c;
      --major-bg: #ffedd5;
      --major-fg: #9a3412;
      --minor: #0284c7;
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
      line-height: 1.55;
    }
    header.topbar {
      position: sticky;
      top: 0;
      z-index: 30;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
      padding: 14px 28px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .brand h1 { margin: 0; font-size: 18px; letter-spacing: -0.01em; }
    .brand .sub { font-size: 12.5px; color: var(--muted); margin-top: 2px; }
    .nav-links { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .nav-links a {
      text-decoration: none;
      color: var(--text);
      font-size: 12.5px;
      font-weight: 500;
      padding: 5px 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--surface);
    }
    .nav-links a:hover { border-color: var(--accent); color: var(--accent); }
    .vp-controls { display: flex; gap: 6px; }
    .vp-btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      padding: 5px 11px;
      border-radius: 7px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .vp-btn.active { background: var(--accent); color: #fff; border-color: var(--accent); }
    main { max-width: 1440px; margin: 0 auto; padding: 24px 28px 72px; }
    .verdict-banner {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 6px solid var(--blocker);
      border-radius: 14px;
      padding: 20px 24px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      margin-bottom: 20px;
    }
    .verdict-title { font-size: 20px; font-weight: 800; color: var(--blocker-fg); }
    .verdict-sub { font-size: 13.5px; color: var(--muted); margin-top: 4px; }
    .kpi-strip { display: flex; gap: 10px; flex-wrap: wrap; }
    .kpi {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 8px 14px;
      text-align: center;
      min-width: 94px;
    }
    .kpi .num { font-size: 20px; font-weight: 800; line-height: 1.1; }
    .kpi .lbl { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; margin-top: 2px; }
    .kpi.k-blocker .num { color: var(--blocker); }
    .kpi.k-major .num { color: var(--major); }
    .kpi.k-minor .num { color: var(--minor); }
    .user-spotlight {
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-left: 5px solid #2563eb;
      border-radius: 12px;
      padding: 16px 20px;
      margin-bottom: 26px;
    }
    .user-spotlight h2 { margin: 0 0 6px; font-size: 15.5px; color: #1e3a8a; }
    .user-spotlight p { margin: 0; font-size: 13.5px; color: #1e40af; }
    h2.sec-title {
      font-size: 18px;
      margin: 28px 0 14px;
      letter-spacing: -0.01em;
    }
    .badge {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
    }
    .badge-blocker { background: var(--blocker-bg); color: var(--blocker-fg); }
    .badge-major { background: var(--major-bg); color: var(--major-fg); }
    .badge-minor { background: var(--minor-bg); color: var(--minor-fg); }
    .cluster-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 5px solid var(--border);
      border-radius: 12px;
      padding: 18px 20px;
      margin-bottom: 14px;
    }
    .cluster-card.sev-blocker { border-left-color: var(--blocker); }
    .cluster-card.sev-major { border-left-color: var(--major); }
    .cluster-card.sev-minor { border-left-color: var(--minor); }
    .cluster-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 8px;
    }
    .cluster-id-wrap { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .consensus-tag { font-size: 12px; font-weight: 600; color: var(--muted); }
    .cluster-states { font-size: 12px; color: var(--muted); }
    .cluster-card h3 { margin: 0 0 8px; font-size: 16px; }
    .skill-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
    .skill-chip {
      font-size: 11.5px;
      background: var(--surface-2);
      color: #334155;
      border: 1px solid var(--border);
      padding: 2px 8px;
      border-radius: 6px;
    }
    .cluster-body {
      display: grid;
      grid-template-columns: 1.15fr 1fr;
      gap: 16px;
    }
    @media (max-width: 960px) { .cluster-body { grid-template-columns: 1fr; } }
    .cluster-col {
      background: var(--surface-2);
      border-radius: 9px;
      padding: 12px 14px;
    }
    .cluster-col.col-fix { background: #f0fdf4; border: 1px solid #bbf7d0; }
    .col-label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
      margin-bottom: 6px;
    }
    .cluster-col.col-fix .col-label { color: #166534; }
    .cluster-col p { margin: 0; font-size: 13.5px; }
    .state-block {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 16px;
    }
    .state-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .state-head h3 { margin: 0; font-size: 15.5px; }
    .state-head span { font-size: 12.5px; color: var(--muted); }
    .vp-grid { display: grid; gap: 14px; }
    .vp-grid[data-view-mode="800"] { grid-template-columns: 1fr; }
    .vp-grid[data-view-mode="800"] .vp-720 { display: none; }
    .vp-grid[data-view-mode="720"] { grid-template-columns: 1fr; }
    .vp-grid[data-view-mode="720"] .vp-800 { display: none; }
    .vp-grid[data-view-mode="both"] { grid-template-columns: 1fr 1fr; }
    .vp-tag { font-size: 11.5px; font-weight: 700; color: var(--muted); margin-bottom: 6px; }
    .vp-pane img {
      width: 100%;
      height: auto;
      display: block;
      border-radius: 8px;
      border: 1px solid var(--border);
      cursor: zoom-in;
    }
    .critic-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      margin-bottom: 12px;
      overflow: hidden;
    }
    .critic-card summary {
      padding: 14px 18px;
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      list-style: none;
    }
    .critic-card summary::-webkit-details-marker { display: none; }
    .critic-sum-left { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
    .critic-screen { font-size: 12.5px; color: var(--muted); font-family: ui-monospace, Consolas, monospace; }
    .critic-sum-right { display: flex; gap: 6px; }
    .critic-content {
      padding: 0 18px 18px;
      border-top: 1px solid var(--border);
    }
    .obs-box {
      background: var(--surface-2);
      border-radius: 10px;
      padding: 12px 16px;
      margin: 14px 0;
      font-size: 13.5px;
    }
    .obs-box h4, .critic-content h4 { margin: 0 0 8px; font-size: 14px; }
    .obs-box p { margin: 6px 0; }
    .friction-wrap ul { margin: 6px 0 0; padding-left: 18px; }
    .friction-wrap li { margin-bottom: 4px; }
    .findings-grid { display: grid; gap: 10px; }
    .f-item {
      border: 1px solid var(--border);
      border-left: 4px solid var(--border);
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 13.5px;
    }
    .f-item.sev-blocker { border-left-color: var(--blocker); }
    .f-item.sev-major { border-left-color: var(--major); }
    .f-item.sev-minor { border-left-color: var(--minor); }
    .f-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 6px; }
    .f-zone { font-size: 12px; color: var(--muted); }
    .f-issue { margin: 0 0 6px; }
    .f-jtbd { margin: 0; font-size: 12.5px; color: var(--muted); }
    .uncovered-box {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px 22px;
      margin-top: 20px;
    }
    .uncovered-box ul { margin: 8px 0 0; padding-left: 20px; font-size: 13.5px; }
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
    .lightbox img { max-width: 96vw; max-height: 86vh; border-radius: 8px; }
    .lightbox-close {
      position: absolute;
      top: 16px;
      right: 22px;
      background: rgba(255,255,255,0.16);
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 8px 14px;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <h1>ACTRA S1 ClickUI — Независимый визуальный аудит (П1–П5)</h1>
      <div class="sub">Задание «Передне-Задняя Кости Кисти» (30 целей, порог 10) · 6 слепых критиков · 8 скриншотов (1280×800 и 1280×720)</div>
    </div>
    <div class="nav-links">
      <a href="#clusters">Кластеры проблем (6)</a>
      <a href="#screens">Скриншоты (4 состояния)</a>
      <a href="#verbatim">Дословные отчёты критиков (6)</a>
      <a href="#uncovered">Не покрыто гейтом (П5)</a>
    </div>
    <div class="vp-controls">
      <button class="vp-btn active" data-vp="800" onclick="setVp('800')">1280×800</button>
      <button class="vp-btn" data-vp="720" onclick="setVp('720')">1280×720</button>
      <button class="vp-btn" data-vp="both" onclick="setVp('both')">Оба рядом</button>
    </div>
  </header>

  <main>
    <section class="verdict-banner">
      <div>
        <div class="verdict-title">Вычисляемый вердикт (verdict.mjs): ${escapeHtml(verdict.status)}</div>
        <div class="verdict-sub">Открытых блокирующих дефектов (Blocker + Major): <strong>${verdict.openBlockingCount}</strong> из ${verdict.registry.length} замечаний. Ни один из 6 независимых критиков не признал экран пригодным к использованию.</div>
      </div>
      <div class="kpi-strip">
        <div class="kpi k-blocker"><div class="num">${blockersCount}</div><div class="lbl">Blocker</div></div>
        <div class="kpi k-major"><div class="num">${majorsCount}</div><div class="lbl">Major</div></div>
        <div class="kpi k-minor"><div class="num">${minorsCount}</div><div class="lbl">Minor</div></div>
        <div class="kpi"><div class="num">6 / 6</div><div class="lbl">Критиков</div></div>
      </div>
    </section>

    <section class="user-spotlight">
      <h2>Главная претензия пользователя — 100% независимое подтверждение слепыми критиками</h2>
      <p>
        Ваше наблюдение («со 2-го скриншота блок “Цели для поиска” сжимается и ученик на L1 теряет список структур, которые нужно найти») было независимо и без каких-либо подсказок выявлено <strong>всеми 5 из 5 критиков, смотревших состояния с кликами</strong> — причём двое выставили ему статус <strong>Blocker</strong>, а трое <strong>Major</strong>. Критики добавили к этому ещё 2 критических факта: (1) блок «Ваши действия» до проверки вообще не несёт полезной информации и замирает на «Клик 1» даже после 10 кликов; (2) цвета пинов на снимке спойлерят и конфликтуют с цветами целей справа.
      </p>
    </section>

    <h2 class="sec-title" id="clusters">Синтез проблем по приоритетам (6 системных кластеров)</h2>
    ${clustersHtml}

    <h2 class="sec-title" id="screens">Эталонные скриншоты 4 состояний (кликабельны для увеличения)</h2>
    ${statesHtml}

    <h2 class="sec-title" id="verbatim">Дословные отчёты независимых слепых критиков (П2 / П4)</h2>
    ${verbatimHtml}

    <section class="uncovered-box" id="uncovered">
      <h2 style="margin-top:0; font-size:17px;">Не покрыто гейтом (П5)</h2>
      <ul>
        ${UNCOVERED_SCOPE.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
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

fs.writeFileSync(OUT_HTML, html, "utf-8");
console.log(
  `Verdict: ${verdict.status} | Blocker=${blockersCount}, Major=${majorsCount}, Minor=${minorsCount}, Total=${verdict.registry.length}`
);
console.log(`Audit HTML report written to: ${OUT_HTML}`);
