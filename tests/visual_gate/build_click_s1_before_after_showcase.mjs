/**
 * Builds a clean, self-contained Before vs After HTML Showcase Report for S1 ClickUI
 * covering all 3 difficulty levels (L1, L2, L3) at both 1280x800 and 1280x720.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const AUDIT_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate", "click_s1_audit");
const BEFORE_DIR = path.join(AUDIT_DIR, "before");
const OUT_HTML = path.join(AUDIT_DIR, "click_s1_before_after_showcase.html");

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function imgDataUri(filePath) {
  if (!fs.existsSync(filePath)) return "";
  return `data:image/png;base64,${fs.readFileSync(filePath).toString("base64")}`;
}

const LEVELS = {
  L1: [
    {
      id: "01_before_clicks",
      title: "L1 · Состояние 1 · До кликов",
      changes: "Живой счётчик «Отмечено: 0 | Порог: 10 из 30», 1-строчная подсказка, 8+ целей в экране, нейтральные квадратные индексы [1..8], кнопка «Проверить» и корзина неактивны при 0 отметок.",
    },
    {
      id: "02_after_few_clicks",
      title: "L1 · Состояние 2 · После 3 кликов",
      changes: "Главная претензия устранена: «Цели для поиска» больше НЕ сжимаются (убран «Ваши действия» до проверки). Все пины на снимке единого нейтрального цвета без спойлера. Счётчик «Отмечено: 3».",
    },
    {
      id: "03_after_10_clicks",
      title: "L1 · Состояние 3 · После 10 кликов",
      changes: "Все 10 пинов читаемы и не конфликтуют цветами с целями; список целей сохраняет 100% высоты, счётчик показывает «Отмечено: 10 | Порог: 10 из 30».",
    },
    {
      id: "04_after_check",
      title: "L1 · Состояние 4 · После «Проверить»",
      changes: "Семантическая палитра (зелёный / красный / синий), «10 кликов / 30 контуров», чистый «Эталон» без точек на фоне, Error-First вкладка «Ошибки (24)» открыта сразу с «Отметками №9, №10 (мимо)» сверху.",
    },
  ],
  L2: [
    {
      id: "l2_01_before_clicks",
      title: "L2 · Состояние 1 · До кликов",
      changes: "Исправлено «и назовите их», добавлен «Порог: 10 из 30», кнопки «Проверить» и корзина неактивны при 0 отметок.",
    },
    {
      id: "l2_02_after_3_clicks",
      title: "L2 · Состояние 2 · После 3 кликов и подписей",
      changes: "Blocker снят: все 3 длинных анатомических названия читаются целиком без обрезки, неактивные строки не тускнеют, добавлена кнопка «×» удаления отдельной отметки, живой счётчик «Отмечено: 3 | Подписано: 3/3».",
    },
    {
      id: "l2_03_after_10_clicks",
      title: "L2 · Состояние 3 · После 10 кликов и подписей",
      changes: "Широкие поля ввода, плоская вёрстка без тройной матрёшки рамок, нейтральные пины 1–10 без конфликта с пост-проверочной палитрой.",
    },
    {
      id: "l2_04_after_check",
      title: "L2 · Состояние 4 · После «Проверить»",
      changes: "4-статусная палитра: зелёный (верно), янтарный с «!» (ошибка подписи №3, №8), красный с «×» (промах №9, №10). Единые знаменатели «Названия: 6/8», убраны загадочные «41%», вкладка «Ошибки (26)» открыта сразу.",
    },
  ],
  L3: [
    {
      id: "l3_01_before_draw",
      title: "L3 · Состояние 1 · До обводки",
      changes: "Устранено противоречие: пустое состояние говорит «Обведите первую область» с иконкой карандаша, убран лишний жёлтый тег «Обвести», добавлен «Порог: 10 из 30».",
    },
    {
      id: "l3_02_after_3_outlines",
      title: "L3 · Состояние 2 · После 3 обводок",
      changes: "Blocker снят: предыдущие контуры №1 и №2 остаются видимыми на снимке, подписи не обрезаны, живой счётчик «Контуров: 3 | Подписано: 3/3».",
    },
    {
      id: "l3_03_after_check",
      title: "L3 · Состояние 3 · После «Проверить»",
      changes: "Верхний бейдж «0%» больше не обрезается, «Цели: 1/30 | Названия: 1/1 | Лишних: 2» (без загадочных «52%»), 7+ карточек разбора вместо 2, вкладка «Ошибки (29)» с разбором контуров.",
    },
  ],
};

const levelPanesHtml = Object.entries(LEVELS)
  .map(
    ([lvl, items]) => `
  <div class="level-pane" data-level="${lvl}" style="${lvl === "L1" ? "" : "display:none;"}">
    ${items
      .map(
        (it) => `
      <section class="compare-card">
        <div class="compare-head">
          <h3>${escapeHtml(it.title)}</h3>
          <p class="changes-note">${escapeHtml(it.changes)}</p>
        </div>
        <div class="vp-pane vp-800">
          <div class="pair-grid">
            <div class="shot-col">
              <div class="shot-label lbl-before">ДО (1280×800)</div>
              <img src="${imgDataUri(path.join(BEFORE_DIR, `${it.id}_1280x800.png`))}" alt="Before ${escapeHtml(it.title)} 800" loading="lazy" onclick="openLightbox(this.src, 'ДО · ${escapeHtml(it.title)} · 1280×800')" />
            </div>
            <div class="shot-col">
              <div class="shot-label lbl-after">ПОСЛЕ (1280×800)</div>
              <img src="${imgDataUri(path.join(AUDIT_DIR, `${it.id}_1280x800.png`))}" alt="After ${escapeHtml(it.title)} 800" loading="lazy" onclick="openLightbox(this.src, 'ПОСЛЕ · ${escapeHtml(it.title)} · 1280×800')" />
            </div>
          </div>
        </div>
        <div class="vp-pane vp-720" style="display:none;">
          <div class="pair-grid">
            <div class="shot-col">
              <div class="shot-label lbl-before">ДО (1280×720)</div>
              <img src="${imgDataUri(path.join(BEFORE_DIR, `${it.id}_1280x720.png`))}" alt="Before ${escapeHtml(it.title)} 720" loading="lazy" onclick="openLightbox(this.src, 'ДО · ${escapeHtml(it.title)} · 1280×720')" />
            </div>
            <div class="shot-col">
              <div class="shot-label lbl-after">ПОСЛЕ (1280×720)</div>
              <img src="${imgDataUri(path.join(AUDIT_DIR, `${it.id}_1280x720.png`))}" alt="After ${escapeHtml(it.title)} 720" loading="lazy" onclick="openLightbox(this.src, 'ПОСЛЕ · ${escapeHtml(it.title)} · 1280×720')" />
            </div>
          </div>
        </div>
      </section>`
      )
      .join("\n")}
  </div>`
  )
  .join("\n");

const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ACTRA S1 ClickUI (L1 · L2 · L3) — Сравнение ДО / ПОСЛЕ</title>
  <style>
    :root { --bg:#f5f7fa; --surface:#fff; --border:#dce2ec; --text:#141923; --muted:#556072; --accent:#2563eb; }
    * { box-sizing: border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif; background:var(--bg); color:var(--text); line-height:1.5; }
    header { position:sticky; top:0; z-index:20; background:rgba(255,255,255,0.96); backdrop-filter:blur(8px); border-bottom:1px solid var(--border); padding:12px 24px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; }
    h1 { margin:0; font-size:17px; }
    .sub { font-size:12px; color:var(--muted); }
    .toolbar { display:flex; gap:10px; flex-wrap:wrap; }
    .btn-group { display:flex; gap:5px; }
    .tbtn { border:1px solid var(--border); background:var(--surface); color:var(--text); padding:6px 12px; border-radius:8px; font-size:12.5px; font-weight:600; cursor:pointer; }
    .tbtn.active { background:var(--accent); color:#fff; border-color:var(--accent); }
    main { max-width:1540px; margin:0 auto; padding:20px 24px 64px; }
    .compare-card { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:18px 20px; margin-bottom:20px; }
    .compare-head h3 { margin:0 0 4px; font-size:16px; }
    .changes-note { margin:0 0 14px; font-size:13px; color:#166534; background:#f0fdf4; border:1px solid #bbf7d0; padding:8px 12px; border-radius:8px; }
    .pair-grid { display:grid; grid-template-columns:1fr 1fr; gap:16px; }
    @media (max-width: 1050px) { .pair-grid { grid-template-columns:1fr; } }
    .shot-label { font-size:11.5px; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; margin-bottom:6px; display:inline-block; padding:2px 8px; border-radius:6px; }
    .lbl-before { background:#fee2e2; color:#991b1b; }
    .lbl-after { background:#dcfce7; color:#166534; }
    .shot-col img { width:100%; height:auto; display:block; border-radius:8px; border:1px solid var(--border); cursor:zoom-in; }
    .lightbox { position:fixed; inset:0; background:rgba(10,14,22,0.92); z-index:100; display:none; flex-direction:column; align-items:center; justify-content:center; padding:24px; }
    .lightbox.open { display:flex; }
    .lightbox-title { color:#f8fafc; font-size:14px; font-weight:600; margin-bottom:12px; }
    .lightbox img { max-width:96vw; max-height:86vh; border-radius:8px; }
    .lightbox-close { position:absolute; top:16px; right:22px; background:rgba(255,255,255,0.16); color:#fff; border:none; border-radius:8px; padding:8px 14px; cursor:pointer; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>ACTRA S1 ClickUI (L1 · L2 · L3) — Результат редизайна ДО / ПОСЛЕ</h1>
      <div class="sub">Реализация Единой Парадигмы П1–П6 · 22 скриншота (1280×800 и 1280×720) · Кликайте по любому снимку для увеличения</div>
    </div>
    <div class="toolbar">
      <div class="btn-group">
        <button class="tbtn active" data-lvl="L1" onclick="setLevel('L1')">L1 · Клик (4)</button>
        <button class="tbtn" data-lvl="L2" onclick="setLevel('L2')">L2 · Клик + подпись (4)</button>
        <button class="tbtn" data-lvl="L3" onclick="setLevel('L3')">L3 · Обводка + подпись (3)</button>
      </div>
      <div class="btn-group">
        <button class="tbtn active" data-vp="800" onclick="setVp('800')">1280×800</button>
        <button class="tbtn" data-vp="720" onclick="setVp('720')">1280×720</button>
      </div>
    </div>
  </header>
  <main>
    ${levelPanesHtml}
  </main>
  <div class="lightbox" id="lightbox" onclick="closeLightbox(event)">
    <button class="lightbox-close" onclick="closeLightbox()">Закрыть (Esc)</button>
    <div class="lightbox-title" id="lightbox-title"></div>
    <img id="lightbox-img" src="" alt="" />
  </div>
  <script>
    function setLevel(lvl) {
      document.querySelectorAll('.level-pane').forEach(p => p.style.display = p.getAttribute('data-level') === lvl ? '' : 'none');
      document.querySelectorAll('[data-lvl]').forEach(b => b.classList.toggle('active', b.getAttribute('data-lvl') === lvl));
    }
    function setVp(vp) {
      document.querySelectorAll('.vp-800').forEach(el => el.style.display = vp === '800' ? '' : 'none');
      document.querySelectorAll('.vp-720').forEach(el => el.style.display = vp === '720' ? '' : 'none');
      document.querySelectorAll('[data-vp]').forEach(b => b.classList.toggle('active', b.getAttribute('data-vp') === vp));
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
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });
  </script>
</body>
</html>`;

fs.writeFileSync(OUT_HTML, html, "utf-8");
console.log(`Before/After HTML showcase written to: ${OUT_HTML}`);
