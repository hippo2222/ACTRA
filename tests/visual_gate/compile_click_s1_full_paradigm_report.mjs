/**
 * Compiles the full L1 + L2 + L3 computable verdict (verdict.mjs) across all 13 blind critics
 * and generates the master HTML report with:
 *   1. Computable Verdict (L1 + L2 + L3)
 *   2. Cross-Level Contradiction Audit Matrix (auditing every proposed fix for conflicts across L1/L2/L3)
 *   3. Unified 6-Pillar S1 ClickUI Design Paradigm (Design Contract)
 *   4. Interactive 22-screenshot gallery (L1 / L2 / L3 tabs × 1280x800 / 1280x720 / side-by-side + Lightbox)
 *   5. All 13 Verbatim Blind Critic Reports (P2 / P4)
 *   6. Transparent Uncovered Scope (P5)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeGateVerdict } from "./verdict.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const AUDIT_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate", "click_s1_audit");

const L1_MANIFEST = JSON.parse(fs.readFileSync(path.join(AUDIT_DIR, "capture_manifest.json"), "utf-8"));
const L23_MANIFEST = JSON.parse(fs.readFileSync(path.join(AUDIT_DIR, "capture_l2_l3_manifest.json"), "utf-8"));
const L1_REPORTS = JSON.parse(fs.readFileSync(path.join(AUDIT_DIR, "critic_reports.json"), "utf-8")).map((e) => ({
  ...e,
  level: "L1",
}));
const L23_REPORTS = JSON.parse(fs.readFileSync(path.join(AUDIT_DIR, "critic_l2_l3_reports.json"), "utf-8"));
const ALL_REPORTS = [...L1_REPORTS, ...L23_REPORTS];

const UNCOVERED_SCOPE = [
  "Тёмные темы (dark-a / dark-b) и альтернативная светлая тема (light-b) — все 22 скриншота сняты в light-a.",
  "Локали en и uk — проверена только локаль ru.",
  "Оригинальный растровый файл рентгенограммы из S3 — использован 1:1 силуэт по координатам 30 полигонов из tasks_export_2026-12-10.zip.",
  "Интерактивные состояния hover-подсветки, зум/пан на увеличенном холсте, клавиатурная навигация Tab/Enter и полноэкранный просмотр.",
  "Сценарий 100% успешного прохождения (без ошибок) — проверены сценарии с частичными попаданиями, ошибками подписей и промахами.",
];

const runs = ALL_REPORTS.map((entry) => {
  const vpKey = entry.viewport.includes("720") && !entry.viewport.includes("800") ? "1280x720" : "1280x800";
  let sensorReport = { findings: [] };
  if (entry.level === "L1") {
    sensorReport = L1_MANIFEST.captures?.[vpKey]?.["04_after_check"]?.sensors || { findings: [] };
  } else if (entry.level === "L2") {
    sensorReport = L23_MANIFEST.captures?.[vpKey]?.["l2_02_after_3_clicks"]?.sensors || { findings: [] };
  } else {
    sensorReport = L23_MANIFEST.captures?.[vpKey]?.["l3_02_after_3_outlines"]?.sensors || { findings: [] };
  }
  return {
    screenId: entry.report.screenId,
    viewport: entry.viewport,
    sensorReport,
    criticReports: [entry.report],
    resolutions: {},
  };
});

const verdict = computeGateVerdict({
  runs,
  uncoveredScope: UNCOVERED_SCOPE,
});

fs.writeFileSync(path.join(AUDIT_DIR, "verdict_full_l1_l2_l3.json"), JSON.stringify(verdict, null, 2), "utf-8");

const CONTRADICTION_AUDIT = [
  {
    area: "1. Роль правой колонки до проверки",
    naiveRisk:
      "Наивное решение для L1 — «убрать список кликов из правой колонки», а для L2/L3 — «показывать список кликов с полями ввода в правой колонке». Без единого правила возникает разрыв ментальной модели между L1 и L2/L3.",
    verdict: "Согласовано в Единой Парадигме",
    unifiedRule:
      "Инвариант «Одна рабочая колонка = Один список» (Zero Split-Rail): правая колонка НИКОГДА не делится на два конкурирующих скроллящихся блока. Вверху — единая компактная шапка (условие + живой счётчик прогресса/порога + однострочное правило режима). Внизу 100% высоты занимает ровно один релевантный список: на L1 — «Цели для поиска» (без блока «Ваши действия» до проверки), на L2/L3 — «Ваши отметки и подписи» с полноширинными авто-расширяемыми полями и кнопкой удаления конкретной отметки.",
  },
  {
    area: "2. Цвет и нумерация отметок ДО проверки",
    naiveRisk:
      "Если на L1 сделать пины единого нейтрального цвета (чтобы не спойлерить цвета целей), а на L2/L3 оставить «радужную» палитру ради связи с полями ввода, то на L2/L3 сохранится критический баг: оранжевый пин №7 до проверки неотличим от оранжевого статуса ошибки подписи после проверки, а цвета продолжают конфликтовать и повторяться на 8–10 кликах.",
    verdict: "Согласовано в Единой Парадигме",
    unifiedRule:
      "Инвариант «Нейтрально до проверки → Семантично после проверки»: на ВСЕХ трёх уровнях (L1, L2, L3) до нажатия «Проверить» все пользовательские отметки (пины и контуры) имеют ОДИН нейтрально-акцентный цвет (индиго/кобальт с чёткой белой цифрой 1, 2, 3…; активная отметка выделена мягким ореолом). Связь пин↔строка на L2/L3 работает через совпадение цифры + синхронную hover/focus-подсветку. На L1 у списка «Цели для поиска» — нейтральные индексы без радужных кружков. На L3 все предыдущие обводки остаются видимыми (70% яркости), а не исчезают.",
  },
  {
    area: "3. Семантика цветов ПОСЛЕ проверки (L1 vs L2 vs L3)",
    naiveRisk:
      "Если на L1 покрасить пропущенные цели в оранжевый/янтарный, то на L2/L3 этот же янтарный столкнётся со статусом «попал в кость, но ошибся в подписи». Если на L1/L2 ошибки и промахи оба оранжевые — невозможно отличить промах от опечатки.",
    verdict: "Согласовано в Единой Парадигме",
    unifiedRule:
      "Единая 4-статусная семантическая палитра (WCAG 1.4.1 — цвет + форма/иконка): 1) Зелёный + «✓» — полностью верно (попадание в L1; попадание + верная подпись в L2/L3). 2) Янтарный + «!» — частичный успех (верная кость, неверная подпись в L2/L3). 3) Красный + «×» — промах / лишняя отметка (мимо цели или 0% покрытия в L3; знак «×» вынесен без наезда на цифру «10»). 4) Спокойный сине-сланцевый пунктир — пропущенная эталонная цель на «Эталоне».",
  },
  {
    area: "4. Связка «Эталон» ↔ «Разбор ответа»",
    naiveRisk:
      "На всех 3 уровнях список разбора пронумерован (1..30), на «Ваш ответ» стоят номера кликов (1..10), а на «Эталоне» 30 контуров вообще без номеров и с другими цветами. Простая перекраска не решает путаницу «номер цели vs номер клика».",
    verdict: "Согласовано в Единой Парадигме",
    unifiedRule:
      "Жёсткое визуальное разделение форм (Semiotic Disambiguation): пользовательские отметки — круглые пины (1), (2)…; эталонные цели — квадратные/скруглённые теги [#1], [#2]… На снимке «Эталон» отображаются номера целей (и интерактивная подсветка нужного контура при наведении/клике по строке разбора), а паразитные точки на фоне удаляются. На L3 бейджи покрытия `%` зажимаются в пределах холста и не обрезаются сверху.",
  },
  {
    area: "5. Метрики, проценты и знаменатели (L1 vs L2 vs L3)",
    naiveRisk:
      "В текущей реализации L2 показывает «Названия: 6/30» сверху и «Названия: 6/8» снизу + загадочные «41%», а L3 показывает «52%» при «Цели: 1/30 | Названия: 1/30». Правка только подписи на L1 оставит математические противоречия на L2/L3.",
    verdict: "Согласовано в Единой Парадигме",
    unifiedRule:
      "Единый источник истины по метрикам: «Цели: X/30 (порог 10)» (подсветка статуса порога), «Названия: Y/X» (всегда от числа найденных целей, одинаково в шапке и разборе), «Лишних: Z». Никаких безымянных процентов «41%» / «52%». Шапка левой панели укладывается в одну строку на 1280×720. Нижний футер не дублирует счётчики и показывает «Задание вернётся...» только если повтор реально запланирован сессией.",
  },
  {
    area: "6. Плотность списка разбора, вкладка по умолчанию и копирайт",
    naiveRisk:
      "Если на L1 уплотнить карточки и открывать вкладку «Ошибки», а на L2/L3 оставить громоздкие 4-строчные карточки с повтором «Подпись верна: «<полное название>»» и пропадающими «Лишними: 2», то на 1280×720 разбор L2/L3 останется нечитаемым.",
    verdict: "Согласовано в Единой Парадигме",
    unifiedRule:
      "Единый компактный разбор Error-First для L1, L2, L3: при наличии ошибок по умолчанию активна вкладка «Ошибки (N)» с прозрачной группировкой («Лишние отметки», «Ошибки в названиях», «Пропущенные цели» — включая разбор 0%-контуров L3!). Карточка занимает 1–2 компактные строки (статус в одну линию с названием, без дублирования названия в строке «Подпись верна»). Везде: явный скроллбар + нижний fade, disabled-состояние «Проверить»/«Очистить» при 0 отметок, корректные склонения («10 кликов», «30 контуров») и согласованный промпт («и назовите их»).",
  },
];

const UNIFIED_PILLARS = [
  {
    num: "П1",
    title: "Одноцелевая правая колонка (Zero Split-Rail)",
    scope: "L1 · L2 · L3 (до проверки)",
    spec: "Единая компактная шапка (формулировка + живой счётчик «Отмечено / Порог / Всего» + 1-строчное правило режима) + ровно ОДИН список на 100% оставшейся высоты. L1: «Цели для поиска» (без «Ваши действия»). L2/L3: «Ваши отметки и подписи» с полноширинным auto-grow `<textarea>`, без обесцвечивания неактивных строк и с кнопкой `×` удаления отдельной отметки.",
  },
  {
    num: "П2",
    title: "Нейтральный ввод → Семантический разбор",
    scope: "L1 · L2 · L3 (до и после проверки)",
    spec: "До проверки все пины/контуры — одного нейтрального цвета (индиго + номер клика), без спойлера цвета цели. На L3 предыдущие контуры остаются видимыми (70% opacity). После проверки включается строгая 4-статусная палитра: Зелёный `✓` (верно), Янтарный `!` (верная кость, неверная подпись), Красный `×` (промах/лишний, `×` не перекрывает цифру), Сине-сланцевый (пропущенный эталон).",
  },
  {
    num: "П3",
    title: "Разделение нумерации и синхронизация с «Эталоном»",
    scope: "L1 · L2 · L3 (после проверки)",
    spec: "Круглый бейдж `(2)` = ваш клик/контур №2; квадратный тег `[#4]` = эталонная цель №4. На снимке «Эталон» отображаются номера целей, убраны паразитные фоновые точки, а клик/hover по строке разбора подсвечивает соответствующий контур. На L3 плашки `%` зажаты внутри холста без обрезки сверху.",
  },
  {
    num: "П4",
    title: "Честная математика и однострочная шапка сравнения",
    scope: "L1 · L2 · L3 (после проверки)",
    spec: "Единые знаменатели (`Цели: X/30 (порог 10)`, `Названия: Y/X`, `Лишних: Z`), удаление безымянных `41%` / `52%`, однострочный хедер левой панели на 1280×720, футер без дублирования счётчиков и без ложного обещания повтора при `max_iterations = 1`.",
  },
  {
    num: "П5",
    title: "Компактный Error-First разбор",
    scope: "L1 · L2 · L3 (после проверки)",
    spec: "При наличии ошибок открыта вкладка «Ошибки» с явными подгруппами (лишние отметки, ошибки подписей, пропуски — в т.ч. объяснение проваленных контуров L3). Карточки 1.5 строки (6–8 карточек в экране вместо 2), видимый скроллбар + нижний fade.",
  },
  {
    num: "П6",
    title: "Честные аффордансы, грамматика и компактная шапка",
    scope: "L1 · L2 · L3 (все состояния)",
    spec: "При 0 отметок кнопки «Проверить» и «Очистить всё» неактивны (`disabled`). Пустое состояние L3 говорит «Обведите контур», а не «Кликните». Убран лишний жёлтый тег «Обвести». Исправлены склонения (`10 кликов`, `30 контуров`) и согласование (`и назовите их`). Тонкая верхняя полоса навигации экономит высоту на 1280×720.",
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

const GALLERY_BY_LEVEL = {
  L1: [
    { id: "01_before_clicks", title: "L1 · Состояние 1 · До кликов", cap: "0 кликов, 30 целей (порог 10)" },
    { id: "02_after_few_clicks", title: "L1 · Состояние 2 · После 3 кликов", cap: "Коллапс «Цели для поиска» до 2 строк + пустой блок «Ваши действия»" },
    { id: "03_after_10_clicks", title: "L1 · Состояние 3 · После 10 кликов", cap: "8 попаданий + 2 промаха; правая панель не изменилась ни на пиксель" },
    { id: "04_after_check", title: "L1 · Состояние 4 · После «Проверить»", cap: "«Эталон» без номеров, «10 клика / 30 контура», вкладка «Все (32)»" },
  ],
  L2: [
    { id: "l2_01_before_clicks", title: "L2 · Состояние 1 · До кликов", cap: "Активная «Проверить» при 0 отметок, «кости ... и назовите её», нет порога" },
    { id: "l2_02_after_3_clicks", title: "L2 · Состояние 2 · После 3 кликов и подписей", cap: "Обрезка текста во всех 3 полях ввода + блёклые неактивные строки" },
    { id: "l2_03_after_10_clicks", title: "L2 · Состояние 3 · После 10 кликов и подписей", cap: "Срез карточки №6 сверху, тройные рамки, 40px пустоты справа от инпута" },
    { id: "l2_04_after_check", title: "L2 · Состояние 4 · После «Проверить»", cap: "Названия 6/30 vs 6/8, «41%», конфликт оранжевых пинов (7 vs 3,8,9,10)" },
  ],
  L3: [
    { id: "l3_01_before_draw", title: "L3 · Состояние 1 · До обводки", cap: "Противоречие: «Обведите контур» vs «Кликните по анатомической области»" },
    { id: "l3_02_after_3_outlines", title: "L3 · Состояние 2 · После 3 обводок", cap: "Blocker: контуры №1 и №2 исчезли со снимка; обрезка подписей 1 и 2" },
    { id: "l3_03_after_check", title: "L3 · Состояние 3 · После «Проверить»", cap: "Безымянные «52%», срез бейджа «0%» сверху, «Лишних: 2» не разобраны" },
  ],
};

const blockersCount = verdict.registry.filter((r) => r.severity === "Blocker").length;
const majorsCount = verdict.registry.filter((r) => r.severity === "Major").length;
const minorsCount = verdict.registry.filter((r) => r.severity === "Minor").length;

const ROLE_LABELS = {
  student: "Самообучающийся студент",
  visual_critic: "Визуальный критик",
  wildcard: "Непредвзятый критик (Wildcard)",
  methodist: "Методист самообучения",
};

const matrixHtml = CONTRADICTION_AUDIT.map(
  (row) => `
  <tr>
    <td><strong>${escapeHtml(row.area)}</strong></td>
    <td>${escapeHtml(row.naiveRisk)}</td>
    <td><span class="badge badge-ok">${escapeHtml(row.verdict)}</span></td>
    <td>${escapeHtml(row.unifiedRule)}</td>
  </tr>`
).join("\n");

const pillarsHtml = UNIFIED_PILLARS.map(
  (p) => `
  <article class="pillar-card">
    <div class="pillar-head">
      <span class="pillar-num">${escapeHtml(p.num)}</span>
      <span class="pillar-scope">${escapeHtml(p.scope)}</span>
    </div>
    <h3>${escapeHtml(p.title)}</h3>
    <p>${escapeHtml(p.spec)}</p>
  </article>`
).join("\n");

const gallerySectionsHtml = Object.entries(GALLERY_BY_LEVEL)
  .map(
    ([lvl, items]) => `
  <div class="level-pane" data-level="${lvl}" style="${lvl === "L1" ? "" : "display:none;"}">
    ${items
      .map(
        (it) => `
      <section class="state-block">
        <div class="state-head">
          <h3>${escapeHtml(it.title)}</h3>
          <span>${escapeHtml(it.cap)}</span>
        </div>
        <div class="vp-grid" data-view-mode="800">
          <div class="vp-pane vp-800">
            <div class="vp-tag">1280 × 800</div>
            <img src="${imgDataUri(`${it.id}_1280x800.png`)}" alt="${escapeHtml(it.title)} 1280x800" loading="lazy" onclick="openLightbox(this.src, '${escapeHtml(it.title)} · 1280×800')" />
          </div>
          <div class="vp-pane vp-720">
            <div class="vp-tag">1280 × 720</div>
            <img src="${imgDataUri(`${it.id}_1280x720.png`)}" alt="${escapeHtml(it.title)} 1280x720" loading="lazy" onclick="openLightbox(this.src, '${escapeHtml(it.title)} · 1280×720')" />
          </div>
        </div>
      </section>`
      )
      .join("\n")}
  </div>`
  )
  .join("\n");

const verbatimHtml = ALL_REPORTS.map((entry) => {
  const r = entry.report;
  const roleTitle = ROLE_LABELS[r.role] || r.role;
  const bCount = r.findings.filter((f) => f.severity === "Blocker").length;
  const mCount = r.findings.filter((f) => f.severity === "Major").length;
  const minCount = r.findings.filter((f) => f.severity === "Minor").length;
  return `
  <details class="critic-card">
    <summary>
      <div class="critic-sum-left">
        <span class="badge badge-lvl">${escapeHtml(entry.level)}</span>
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
        <p><strong>Своими словами:</strong> ${escapeHtml(r.observations.screenRequestInOwnWords)}</p>
        <p><strong>Порядок взгляда:</strong> ${escapeHtml((r.observations.eyeOrder || []).join(" → "))}</p>
        <p><strong>Визуальная физика:</strong> ${escapeHtml(r.observations.visualPhysicsNotes)}</p>
        <ul>${(r.observations.walkthroughFriction || []).map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
      </div>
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
            <p class="f-jtbd"><strong>JTBD:</strong> ${escapeHtml(f.whyItHurtsJTBD)}</p>
          </div>`
          )
          .join("")}
      </div>
    </div>
  </details>`;
}).join("\n");

const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ACTRA S1 ClickUI (L1 · L2 · L3) — Полный аудит и Единая Парадигма редизайна</title>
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
      padding: 12px 26px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand h1 { margin: 0; font-size: 17.5px; }
    .brand .sub { font-size: 12px; color: var(--muted); }
    .nav-links { display: flex; gap: 7px; flex-wrap: wrap; }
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
    main { max-width: 1460px; margin: 0 auto; padding: 22px 26px 72px; }
    .verdict-banner {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 6px solid var(--blocker);
      border-radius: 14px;
      padding: 18px 22px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      margin-bottom: 22px;
    }
    .verdict-title { font-size: 19px; font-weight: 800; color: var(--blocker-fg); }
    .verdict-sub { font-size: 13.5px; color: var(--muted); margin-top: 4px; }
    .kpi-strip { display: flex; gap: 10px; flex-wrap: wrap; }
    .kpi {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 8px 14px;
      text-align: center;
      min-width: 88px;
    }
    .kpi .num { font-size: 20px; font-weight: 800; line-height: 1.1; }
    .kpi .lbl { font-size: 10.5px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; margin-top: 2px; }
    .kpi.k-blocker .num { color: var(--blocker); }
    .kpi.k-major .num { color: var(--major); }
    .kpi.k-minor .num { color: var(--minor); }
    h2.sec-title { font-size: 18px; margin: 28px 0 12px; }
    .sec-desc { font-size: 13.5px; color: var(--muted); margin: -6px 0 14px; }
    .badge {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      white-space: nowrap;
    }
    .badge-blocker { background: var(--blocker-bg); color: var(--blocker-fg); }
    .badge-major { background: var(--major-bg); color: var(--major-fg); }
    .badge-minor { background: var(--minor-bg); color: var(--minor-fg); }
    .badge-ok { background: var(--ok-bg); color: var(--ok-fg); }
    .badge-lvl { background: #e0e7ff; color: #3730a3; }
    .matrix-wrap {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      margin-bottom: 24px;
    }
    table.matrix { width: 100%; border-collapse: collapse; font-size: 13.2px; }
    table.matrix th, table.matrix td {
      text-align: left;
      vertical-align: top;
      padding: 12px 14px;
      border-bottom: 1px solid var(--border);
    }
    table.matrix th {
      background: var(--surface-2);
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
    }
    .pillars-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
      gap: 14px;
      margin-bottom: 28px;
    }
    .pillar-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-top: 4px solid var(--accent);
      border-radius: 12px;
      padding: 16px 18px;
    }
    .pillar-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .pillar-num {
      background: #dbeafe;
      color: #1e40af;
      font-weight: 800;
      font-size: 12px;
      padding: 2px 9px;
      border-radius: 6px;
    }
    .pillar-scope { font-size: 11.5px; color: var(--muted); font-weight: 600; }
    .pillar-card h3 { margin: 0 0 8px; font-size: 15.5px; }
    .pillar-card p { margin: 0; font-size: 13.3px; color: #2b3342; }
    .gallery-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 14px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 14px;
    }
    .tab-group { display: flex; gap: 6px; }
    .tab-btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      padding: 6px 13px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .tab-btn.active { background: var(--accent); color: #fff; border-color: var(--accent); }
    .state-block {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 16px;
    }
    .state-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
    .state-head h3 { margin: 0; font-size: 15px; }
    .state-head span { font-size: 12.5px; color: var(--muted); }
    .vp-grid { display: grid; gap: 14px; }
    .vp-grid[data-view-mode="800"] { grid-template-columns: 1fr; }
    .vp-grid[data-view-mode="800"] .vp-720 { display: none; }
    .vp-grid[data-view-mode="720"] { grid-template-columns: 1fr; }
    .vp-grid[data-view-mode="720"] .vp-800 { display: none; }
    .vp-grid[data-view-mode="both"] { grid-template-columns: 1fr 1fr; }
    .vp-tag { font-size: 11.5px; font-weight: 700; color: var(--muted); margin-bottom: 6px; }
    .vp-pane img { width: 100%; height: auto; display: block; border-radius: 8px; border: 1px solid var(--border); cursor: zoom-in; }
    .critic-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      margin-bottom: 10px;
      overflow: hidden;
    }
    .critic-card summary {
      padding: 12px 16px;
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      list-style: none;
    }
    .critic-card summary::-webkit-details-marker { display: none; }
    .critic-sum-left { display: flex; gap: 9px; align-items: center; flex-wrap: wrap; }
    .critic-screen { font-size: 12px; color: var(--muted); font-family: ui-monospace, Consolas, monospace; }
    .critic-sum-right { display: flex; gap: 6px; }
    .critic-content { padding: 0 16px 16px; border-top: 1px solid var(--border); }
    .obs-box { background: var(--surface-2); border-radius: 8px; padding: 10px 14px; margin: 12px 0; font-size: 13px; }
    .obs-box p { margin: 5px 0; }
    .obs-box ul { margin: 6px 0 0; padding-left: 18px; }
    .findings-grid { display: grid; gap: 8px; }
    .f-item { border: 1px solid var(--border); border-left: 4px solid var(--border); border-radius: 8px; padding: 9px 12px; font-size: 13px; }
    .f-item.sev-blocker { border-left-color: var(--blocker); }
    .f-item.sev-major { border-left-color: var(--major); }
    .f-item.sev-minor { border-left-color: var(--minor); }
    .f-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 4px; }
    .f-zone { font-size: 12px; color: var(--muted); }
    .f-issue { margin: 0 0 4px; }
    .f-jtbd { margin: 0; font-size: 12px; color: var(--muted); }
    .uncovered-box { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 16px 20px; margin-top: 22px; }
    .uncovered-box ul { margin: 8px 0 0; padding-left: 20px; font-size: 13.3px; }
    .lightbox {
      position: fixed; inset: 0; background: rgba(10, 14, 22, 0.92); z-index: 100;
      display: none; flex-direction: column; align-items: center; justify-content: center; padding: 24px;
    }
    .lightbox.open { display: flex; }
    .lightbox-title { color: #f8fafc; font-size: 14px; font-weight: 600; margin-bottom: 12px; }
    .lightbox img { max-width: 96vw; max-height: 86vh; border-radius: 8px; }
    .lightbox-close {
      position: absolute; top: 16px; right: 22px; background: rgba(255,255,255,0.16);
      color: #fff; border: none; border-radius: 8px; padding: 8px 14px; cursor: pointer;
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <h1>ACTRA S1 ClickUI (L1 · L2 · L3) — Полный аудит и Единая Парадигма</h1>
      <div class="sub">13 независимых слепых критиков · 22 скриншота (1280×800 и 1280×720) · Перекрёстный аудит противоречий</div>
    </div>
    <nav class="nav-links">
      <a href="#matrix">Аудит противоречий (6)</a>
      <a href="#paradigm">Единая парадигма (П1–П6)</a>
      <a href="#gallery">Скриншоты L1/L2/L3 (22)</a>
      <a href="#verbatim">Отчёты критиков (13)</a>
      <a href="#uncovered">Не покрыто (П5)</a>
    </nav>
  </header>

  <main>
    <section class="verdict-banner">
      <div>
        <div class="verdict-title">Вычисляемый вердикт (L1 + L2 + L3): ${escapeHtml(verdict.status)}</div>
        <div class="verdict-sub">Открытых блокирующих дефектов (Blocker + Major): <strong>${verdict.openBlockingCount}</strong> из ${verdict.registry.length} замечаний (включая DOM-сенсоры и все 13 отчётов).</div>
      </div>
      <div class="kpi-strip">
        <div class="kpi k-blocker"><div class="num">${blockersCount}</div><div class="lbl">Blocker</div></div>
        <div class="kpi k-major"><div class="num">${majorsCount}</div><div class="lbl">Major</div></div>
        <div class="kpi k-minor"><div class="num">${minorsCount}</div><div class="lbl">Minor</div></div>
        <div class="kpi"><div class="num">13</div><div class="lbl">Критиков</div></div>
        <div class="kpi"><div class="num">22</div><div class="lbl">Снимка</div></div>
      </div>
    </section>

    <h2 class="sec-title" id="matrix">Перекрёстный аудит направлений исправления (проверка на противоречия L1 ↔ L2 ↔ L3)</h2>
    <p class="sec-desc">Каждое предлагаемое изменение проверено на конфликты между базовым уровнем (L1 — поиск по списку), средним (L2 — клик + подпись) и продвинутым (L3 — обводка + подпись).</p>
    <div class="matrix-wrap">
      <table class="matrix">
        <thead>
          <tr>
            <th style="width:17%;">Зона / Ось</th>
            <th style="width:27%;">Риск противоречия при точечных фиксах</th>
            <th style="width:14%;">Статус аудита</th>
            <th style="width:42%;">Согласованное правило Единой Парадигмы</th>
          </tr>
        </thead>
        <tbody>
          ${matrixHtml}
        </tbody>
      </table>
    </div>

    <h2 class="sec-title" id="paradigm">Единая Парадигма редизайна S1 ClickUI (Design Contract П1–П6)</h2>
    <p class="sec-desc">Непротиворечивая архитектура, в рамках которой L1, L2 и L3 ощущаются как ступени одного целостного тренажёра, а не три разрозненных экрана.</p>
    <div class="pillars-grid">
      ${pillarsHtml}
    </div>

    <h2 class="sec-title" id="gallery">Галерея скриншотов L1 / L2 / L3 (22 снимка)</h2>
    <div class="gallery-toolbar">
      <div class="tab-group">
        <button class="tab-btn active" data-lvl="L1" onclick="setLevel('L1')">L1 · Клик по списку (4)</button>
        <button class="tab-btn" data-lvl="L2" onclick="setLevel('L2')">L2 · Клик + подпись (4)</button>
        <button class="tab-btn" data-lvl="L3" onclick="setLevel('L3')">L3 · Обводка + подпись (3)</button>
      </div>
      <div class="tab-group">
        <button class="tab-btn active" data-vp="800" onclick="setVp('800')">1280×800</button>
        <button class="tab-btn" data-vp="720" onclick="setVp('720')">1280×720</button>
        <button class="tab-btn" data-vp="both" onclick="setVp('both')">Оба рядом</button>
      </div>
    </div>
    ${gallerySectionsHtml}

    <h2 class="sec-title" id="verbatim">Дословные отчёты всех 13 независимых слепых критиков (П2 / П4)</h2>
    ${verbatimHtml}

    <section class="uncovered-box" id="uncovered">
      <h2 style="margin:0 0 8px; font-size:17px;">Не покрыто гейтом (П5)</h2>
      <ul>
        ${UNCOVERED_SCOPE.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
      </ul>
    </section>
  </main>

  <div class="lightbox" id="lightbox" onclick="closeLightbox(event)">
    <button class="lightbox-close" onclick="closeLightbox()">Закрыть (Esc)</button>
    <div class="lightbox-title" id="lightbox-title"></div>
    <img id="lightbox-img" src="" alt="" />
  </div>

  <script>
    function setLevel(lvl) {
      document.querySelectorAll('.level-pane').forEach(p => {
        p.style.display = p.getAttribute('data-level') === lvl ? '' : 'none';
      });
      document.querySelectorAll('[data-lvl]').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-lvl') === lvl);
      });
    }
    function setVp(mode) {
      document.querySelectorAll('.vp-grid').forEach(g => g.setAttribute('data-view-mode', mode));
      document.querySelectorAll('[data-vp]').forEach(b => b.classList.toggle('active', b.getAttribute('data-vp') === mode));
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

const OUT_HTML = path.join(AUDIT_DIR, "click_s1_full_l1_l2_l3_paradigm_report.html");
fs.writeFileSync(OUT_HTML, html, "utf-8");
console.log(
  `FULL L1+L2+L3 Verdict: ${verdict.status} | Blocker=${blockersCount}, Major=${majorsCount}, Minor=${minorsCount}, Total=${verdict.registry.length}`
);
console.log(`Master HTML report written to: ${OUT_HTML}`);
