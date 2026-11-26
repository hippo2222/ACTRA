import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const VG_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate");
const BEFORE_DIR = path.join(VG_DIR, "wave4c1_before");
const AFTER_DIR = path.join(VG_DIR, "wave4c1_after");
const OUTPUT_HTML = path.join(VG_DIR, "wave4c1_before_after.html");

const WAVE4C1_FINDING_KEYS = [
  "test_ui_variants:student:finding_1",
  "test_ui_variants:student:finding_2",
  "test_ui_variants:wildcard:finding_1",
  "test_ui_variants:wildcard:finding_2",
  "s3_results:student:finding_1",
  "s3_results:wildcard:finding_1",
  "click_ui:student:finding_1",
  "imagelabel_ui:student:finding_4",
  "imagelabel_ui:visual_critic:finding_4",
  "imagelabel_ui:visual_critic:finding_5",
  "open_answer_variants:student:finding_4",
  "open_answer_variants:student:finding_5",
  "open_answer_variants:visual_critic:finding_4",
];

const ROLE_LABELS = {
  student: "Ученик / студент",
  visual_critic: "Визуальный критик",
  wildcard: "Непредвзятый критик",
};

const PAIRS = [
  {
    id: "test_l2",
    module: "TestUI L2 + S1 тулбар",
    title: "1. TestUI L2 — честный частичный вердикт при 1 правильном и 1 неверном ответе",
    file: "vg_test_l2_after_720.png",
    viewport: "1280×720",
    findingKeys: ["test_ui_variants:student:finding_2", "test_ui_variants:wildcard:finding_1"],
    codeFiles: [
      "frontend/S1/task-renderer.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "Вопрос 1 («Митаз») засчитан с опечаткой («Верно (опечатка)»), Вопрос 2 провален, но внизу горел категоричный красный бейдж «Неверно».",
    afterSummary:
      "Нижний пилл в тулбаре S1 показывает фактический счёт «Тест: 1 из 2 верно» вместо бинарного «Неверно».",
    notes: [
      "ДО: противоречие между зелёным статусом вопроса №1 («Верно (опечатка)») и красным «Неверно» в подвале экрана.",
      "ПОСЛЕ: extractMultiQuestionTestScore() в task-renderer.js выводит «Тест: 1 из 2 верно» (#toolbar-verdict-pill).",
      "На последующие этапы (4C-4): метки «Итерация 2» и «Сложность: 2/2» в шапке S1 не входили в объём 4C-1.",
    ],
    beforeTagCaption: "В подвале категоричное «Неверно» при частично верном тесте",
    afterTagCaption: "В подвале фактический счёт «Тест: 1 из 2 верно»",
  },
  {
    id: "test_multi",
    module: "TestUI Multi-choice + S1",
    title: "2. TestUI Multi-choice — визуальное отличие пропущенного правильного ответа от выбранного",
    file: "vg_test_multi_after_720.png",
    viewport: "1280×720",
    findingKeys: [
      "test_ui_variants:student:finding_1",
      "test_ui_variants:student:finding_2",
      "test_ui_variants:wildcard:finding_1",
      "test_ui_variants:wildcard:finding_2",
    ],
    codeFiles: [
      "frontend/TestUI/TestUI.question.js",
      "frontend/S1/task-renderer.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "У пропущенного правильного варианта «Хлоропласт» стояла сплошная галочка в квадрате и бейдж «Правильный» — иконка сливалась с выбранной «Митохондрией», а внизу отображалось «Неверно».",
    afterSummary:
      "У «Хлоропласта» пустой пунктирный квадрат (.tui-choice-icon--reference, reviewState='missed-correct') и явный бейдж «Правильный (не выбран)»; внизу — «Тест: 1 из 2 верно».",
    notes: [
      "ДО: одинаковая иконка [✓] на выбранном («Митохондрия») и пропущенном («Хлоропласт») пунктах сбивала ученика при разборе.",
      "ПОСЛЕ: выбранный верный ответ сохраняет заполненный зелёный квадрат с галочкой («Выбрано верно»), пропущенный эталон получает пунктирный контур без галочки и подпись «Правильный (не выбран)».",
      "Ошибочный выбор («Рибосома») чётко отделён красной иконкой [×] и бейджем «Ваш выбор».",
    ],
    beforeTagCaption: "«Хлоропласт» со сплошной галочкой [✓] и «Правильный», внизу «Неверно»",
    afterTagCaption: "Пустой пунктирный квадрат + «Правильный (не выбран)» + «Тест: 1 из 2 верно»",
  },
  {
    id: "s3_3iter",
    module: "S3 Итоги (3 итерации)",
    title: "3. S3 Итоги (3 прохода) — честная арифметика попыток, хронометраж и статусы исправленных ошибок",
    file: "vg_w3b_s3_results_3iter_720.png",
    viewport: "1280×720",
    findingKeys: ["s3_results:student:finding_1", "s3_results:wildcard:finding_1"],
    codeFiles: [
      "desktop-app/api/session_api.py",
      "frontend/S3/index.html",
      "frontend/assets/s3-results.css",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "KPI «Всего заданий» показывал 9 (попытки вместо 2 заданий), «Время» (0:11) не сходилось с суммой итераций (0:02 + 0:01 + 0:01 = 0:04), а оба исправленных задания висели с красными треугольниками ошибки.",
    afterSummary:
      "«Всего заданий: 2» (подстрока «Всего попыток: 9»), «67% попыток · итог 100%», сумма итераций (0:03 + 0:05 + 0:03 = 0:11) совпадает с «Время: 0:11», исправленные задания отмечены «Исправлено в проходе 3».",
    notes: [
      "ДО: ученик видел «Всего заданий: 9» при 2 заданиях комплекса и не понимал, исправлены ли «Роль рибосом» и «Световая фаза фотосинтеза» к 3-му проходу.",
      "ПОСЛЕ: unique_tasks_count = 2 вынесен в главный KPI, total_attempts = 9 в подстроку; в «Верных ответов» показано «67% попыток · итог 100%».",
      "Длительность каждой итерации считается по цепочке iteration_timestamps / prev_end / end_time — сумма (0:11) сходится с общим временем сессии.",
      "На 4C-4: порядок/приоритет основной кнопки CTA («Вернуться на главную» vs «Разобрать ошибки») запланирован в 4C-4.",
    ],
    beforeTagCaption: "Всего заданий: 9, время 0:04 vs 0:11, красные иконки у исправленных",
    afterTagCaption: "2 задания / 9 попыток, время 0:03+0:05+0:03=0:11, «Исправлено в проходе 3»",
  },
  {
    id: "s3_1iter",
    module: "S3 Итоги (1 итерация)",
    title: "4. S3 Итоги (контрольный блок, 1 проход) — синхронное время итерации и явный статус неисправленной ошибки",
    file: "vg_w3b_s3_results_720.png",
    viewport: "1280×720",
    findingKeys: ["s3_results:student:finding_1", "s3_results:wildcard:finding_1"],
    codeFiles: [
      "desktop-app/api/session_api.py",
      "frontend/S3/index.html",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "В карточке «Итерация 1» отображалось «Время 0:00», тогда как верхний KPI «Время» показывал «0:03»; проблемное задание имело общую подпись «Ошибок за все итерации: 1».",
    afterSummary:
      "Карточка «Итерация 1» показывает «Время 0:03» (синхронно с KPI «Время: 0:03»), а неисправленное задание «Роль рибосом» помечено явным статусом «Осталась ошибка».",
    notes: [
      "ДО: рассинхронизация времени для одиночной итерации без промежуточных меток iteration_timestamps (0:00 при реальных 0:03).",
      "ПОСЛЕ: _build_iterations_for_web учитывает session.start_time, session.end_time и вычитает total_pause_seconds.",
      "Избыточная подстрока «Всего попыток» не выводится при одиночном проходе без повторов.",
    ],
    beforeTagCaption: "Итерация 1 показывала 0:00 при общем времени 0:03",
    afterTagCaption: "Время 0:03 синхронизировано + статус «Осталась ошибка»",
  },
  {
    id: "click_l2",
    module: "ClickUI L2",
    title: "5. ClickUI L2 — замена непонятного «85%» на счётчик названий и единый бейдж «Ошибка названия»",
    file: "vg_w3b_click_l2_after_720.png",
    viewport: "1280×720",
    findingKeys: ["click_ui:student:finding_1"],
    codeFiles: [
      "frontend/ClickUI/ClickUI.web.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "В шапке схемы стояло «Цели: 2/2 | 85%» (неясный процент 85% при 100% попадании в точки), а ошибка в подписи слева оформлялась красным крестом [×], а справа в реестре — жёлтым карандашом.",
    afterSummary:
      "В шапке выводится ясная пара «Цели: 2/2 | Названия: 1/2» (двусмысленный «85%» скрыт при всех найденных целях), а оба бейджа «Ошибка названия» приведены к единому янтарному стилю с иконкой edit_note.",
    notes: [
      "ДО: «Цели: 2/2 | 85%» при провале из-за неверной подписи сбивало ученика, а красный [×] слева конфликтовал с янтарным карандашом в «Реестре результатов».",
      "ПОСЛЕ: компактный индикатор [data-clickui='labels-found-compact'] показывает «Названия: 1/2»; бейдж под снимком унифицирован с реестром справа.",
      "На 4C-2 / 4C-3: дублирование блоков «Названия пользователя» и «Реестр результатов», а также перепозиционирование оверлейных бейджей на снимке запланированы в 4C-2 и 4C-3.",
    ],
    beforeTagCaption: "В тулбаре «Цели: 2/2 | 85%», слева красный [×] вместо янтарного",
    afterTagCaption: "«Цели: 2/2 | Названия: 1/2» и единый янтарный бейдж edit_note",
  },
  {
    id: "imagelabel_l2",
    module: "ImageLabelUI L2",
    title: "6. ImageLabelUI L2 — переключение боковой панели в режим результатов и сводка по меткам",
    file: "vg_w3b_imagelabel_l2_after_720.png",
    viewport: "1280×720",
    findingKeys: [
      "imagelabel_ui:student:finding_4",
      "imagelabel_ui:visual_critic:finding_4",
      "imagelabel_ui:visual_critic:finding_5",
    ],
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "После проверки в правой панели оставались допроверочный заголовок «Области для подписи 3 из 3», текст «Введите названия органелл...» и 100%-ная синяя шкала прогресса без итогового счёта.",
    afterSummary:
      "Заголовок переключается на «Результаты по меткам», устаревшая инструкция и шкала ввода скрыты, а сверху добавлена компактная сводка «Верно: 2 из 3» (67%).",
    notes: [
      "ДО: панель после проверки продолжала требовать «Введите названия органелл для каждой пронумерованной области на схеме».",
      "ПОСЛЕ: в L2 post-check обновляются #lvl2-zones-summary-header (пересчитывается и после принятия опечатки), скрываются [data-imagelabel-role='sidebar-prompt'], #lvl2-progress-counter и #lvl2-progress-track.",
      "На 4C-2 / 4C-3: выносные круглые иконки статуса на границе овала и единое оформление разбора L1/L2 отнесены к 4C-2 и 4C-3.",
    ],
    beforeTagCaption: "Оставались заголовок «Области для подписи 3 из 3», инструкция ввода и полоса",
    afterTagCaption: "Режим «Результаты по меткам» + сводка «Верно: 2 из 3 · 67%»",
  },
  {
    id: "imagelabel_l1",
    module: "ImageLabelUI L1",
    title: "7. ImageLabelUI L1 — скрытие устаревшего промпта перетаскивания после отправки ответа",
    file: "vg_w3b_imagelabel_l1_after_720.png",
    viewport: "1280×720",
    findingKeys: [
      "imagelabel_ui:student:finding_4",
      "imagelabel_ui:visual_critic:finding_4",
    ],
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
    ],
    beforeSummary:
      "Под заголовком «Результаты по меткам» сохранялся устаревший призыв к выполнению «Сопоставьте названия органелл с выделенными областями на схеме растительной клетки.»",
    afterSummary:
      "Вводный промпт [data-imagelabel-role='sidebar-prompt'] скрывается после проверки — сразу под заголовком «Результаты по меткам» идут счёт («Верно: 1 из 3 · 33%») и карточки зон.",
    notes: [
      "ДО: пост-туториал ввода мешал восприятию уже завершённой проверки и противоречил заблокированному состоянию схемы.",
      "ПОСЛЕ: L1 и L2 используют единое правило скрытия [data-imagelabel-role='sidebar-prompt'] в режиме разбора.",
      "На 4C-2 / 4C-3: нумерация зон на схеме L1, коллизия бейджа с контуром овала и формат «А → Б» запланированы в 4C-2 и 4C-3.",
    ],
    beforeTagCaption: "Под «Результаты по меткам» оставалась инструкция «Сопоставьте...»",
    afterTagCaption: "Лишняя инструкция скрыта — сразу итог «Верно: 1 из 3 · 33%»",
  },
  {
    id: "oa_multi_seq",
    module: "OpenAnswerUI Multi-Seq + S1",
    title: "8. OpenAnswerUI Multi-Seq и S1 — честный прогресс комплекса (50%) и разделение шагов степпера",
    file: "vg_oa_multi_seq_retry_720.png",
    viewport: "1280×720",
    findingKeys: [
      "open_answer_variants:student:finding_4",
      "open_answer_variants:student:finding_5",
      "open_answer_variants:visual_critic:finding_4",
    ],
    codeFiles: [
      "frontend/S1/task-renderer.js",
      "frontend/OpenAnswerUI/OpenAnswerUI.web.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "Полоса прогресса S1 на «Задание 2/2» сразу была заполнена на 100% до ответа, а в полосе степпера справа стояло «Вопрос 2 из 2» без чёткого общего прогресса шагов и локального счётчика у активной карточки.",
    afterSummary:
      "Прогресс-бар S1 честно показывает 50% (1 завершённое задание из 2), в полосе степпера — общий счётчик «Выполнено шагов: 1 из 2», а в активной карточке — «Вопрос 2 из 2».",
    notes: [
      "ДО (S1): сброс SessionState.currentTaskChecked = false выполнялся после расчёта completedCount, поэтому на 2-м задании (2/2) полоса сразу закрашивалась на 100%.",
      "ПОСЛЕ (S1): currentTaskChecked сбрасывается до расчёта ширины шкалы прогресса — при 1 выполненном задании из 2 заполнено ровно 50%.",
      "ПОСЛЕ (OpenAnswerUI): полоса степпера отображает общий прогресс [data-openanswerui='steps-progress'] («Выполнено шагов: 1 из 2»), а активная карточка получила локальный счётчик [data-openanswerui='active-step-counter'] («Вопрос 2 из 2»).",
    ],
    beforeTagCaption: "Полоса S1 заполнена на 100% до ответа + в степпере «Вопрос 2 из 2»",
    afterTagCaption: "Полоса S1 на 50%, степпер «Выполнено шагов: 1 из 2», карточка «Вопрос 2 из 2»",
  },
];

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function readJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing required file (${label}): ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function ensureAllPairImagesExist() {
  for (const pair of PAIRS) {
    for (const [label, dir] of [
      ["wave4c1_before", BEFORE_DIR],
      ["wave4c1_after", AFTER_DIR],
    ]) {
      const fullPath = path.join(dir, pair.file);
      if (!fs.existsSync(fullPath)) {
        throw new Error(`Missing PNG for ${pair.id} (${label}): ${fullPath}`);
      }
      const stat = fs.statSync(fullPath);
      if (stat.size < 10240) {
        throw new Error(`Suspiciously small PNG (${stat.size} bytes): ${fullPath}`);
      }
    }
  }
}

function buildCriticFindingIndex(criticReports) {
  const index = new Map();
  for (const report of criticReports.reports || []) {
    const findings = report?.parsed?.findings || [];
    for (const f of findings) {
      const key = `${report.screenId}:${report.role}:${f.id}`;
      index.set(key, {
        key,
        screenId: report.screenId,
        role: report.role,
        id: f.id,
        severity: f.severity || "Unknown",
        zone: f.zone || "",
        issue: f.issue || "",
        whyItHurtsJTBD: f.whyItHurtsJTBD || "",
      });
    }
  }
  return index;
}

function renderSeverityBadge(severity) {
  const s = String(severity || "").toLowerCase();
  if (s === "blocker") return '<span class="sev sev-blocker">Blocker</span>';
  if (s === "major") return '<span class="sev sev-major">Major</span>';
  if (s === "minor") return '<span class="sev sev-minor">Minor</span>';
  return `<span class="sev">${escapeHtml(severity)}</span>`;
}

function main() {
  ensureAllPairImagesExist();

  const sensorsCurrent = readJson(path.join(AFTER_DIR, "sensors_report.json"), "sensors_report.json");
  const sensorsWave3b = readJson(path.join(AFTER_DIR, "wave3b_sensors.json"), "wave3b_sensors.json");
  const criticReports = readJson(path.join(VG_DIR, "wave4b_critic_reports.json"), "wave4b_critic_reports.json");

  const findingIndex = buildCriticFindingIndex(criticReports);
  const targetedFindings = WAVE4C1_FINDING_KEYS.map((key) => {
    const entry = findingIndex.get(key);
    if (!entry) {
      throw new Error(`4C-1 finding key missing from wave4b_critic_reports.json: ${key}`);
    }
    return entry;
  });

  const currentRunsCount = Number(sensorsCurrent?.summary?.totalRuns || 0);
  const currentFindingsCount = Number(sensorsCurrent?.summary?.totalFindings || 0);
  const wave3bRunsCount = Array.isArray(sensorsWave3b) ? sensorsWave3b.length : 0;
  const wave3bFindingsCount = Array.isArray(sensorsWave3b)
    ? sensorsWave3b.reduce((acc, row) => acc + (Array.isArray(row.findings) ? row.findings.length : 0), 0)
    : 0;
  const totalSensorChecks = currentRunsCount + wave3bRunsCount;
  const totalSensorFindings = currentFindingsCount + wave3bFindingsCount;
  const blockerFindingsCount = targetedFindings.filter((f) => String(f.severity).toLowerCase() === "blocker").length;
  const majorFindingsCount = targetedFindings.filter((f) => String(f.severity).toLowerCase() === "major").length;
  const minorFindingsCount = targetedFindings.filter((f) => String(f.severity).toLowerCase() === "minor").length;

  const lightboxSlides = [];
  const pairCardsHtml = PAIRS.map((pair, pairIdx) => {
    const beforeSlideIdx = lightboxSlides.length;
    lightboxSlides.push({
      src: `./wave4c1_before/${pair.file}`,
      phase: "BEFORE",
      phaseLabel: "ДО · Волна 4Б",
      pairTitle: pair.title,
      caption: `${pair.title} — ДО (Волна 4Б): ${pair.beforeTagCaption}`,
    });
    const afterSlideIdx = lightboxSlides.length;
    lightboxSlides.push({
      src: `./wave4c1_after/${pair.file}`,
      phase: "AFTER",
      phaseLabel: "ПОСЛЕ · Подфаза 4C-1",
      pairTitle: pair.title,
      caption: `${pair.title} — ПОСЛЕ (Подфаза 4C-1): ${pair.afterTagCaption}`,
    });

    const findingPills = pair.findingKeys
      .map((k) => {
        const f = findingIndex.get(k);
        return `<span class="finding-chip">${renderSeverityBadge(f?.severity || "")} <code>${escapeHtml(k)}</code></span>`;
      })
      .join("");

    const codePills = pair.codeFiles.map((cf) => `<code>${escapeHtml(cf)}</code>`).join(", ");

    return `
    <article class="pair-card" id="pair-${escapeHtml(pair.id)}">
      <div class="pair-header">
        <div>
          <h3>${escapeHtml(pair.title)}</h3>
          <div class="pair-sub">
            <span class="pair-module">${escapeHtml(pair.module)}</span>
            <span class="pair-sep">&middot;</span>
            <span>Файлы: ${codePills}</span>
          </div>
        </div>
        <span class="pair-meta">${escapeHtml(pair.viewport)} &middot; <code>${escapeHtml(pair.file)}</code></span>
      </div>
      <div class="finding-chips-row">${findingPills}</div>
      <ul class="pair-notes">
        ${pair.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join("\n        ")}
      </ul>
      <div class="pair-grid">
        <figure>
          <figcaption><span class="tag tag-before">ДО · Волна 4Б</span> ${escapeHtml(pair.beforeTagCaption)}</figcaption>
          <button type="button" class="shot-btn" data-slide-index="${beforeSlideIdx}" aria-label="Увеличить скриншот ДО: ${escapeHtml(pair.title)}">
            <img src="./wave4c1_before/${escapeHtml(pair.file)}" alt="${escapeHtml(pair.title)} — ДО (Волна 4Б)" loading="lazy" />
          </button>
        </figure>
        <figure>
          <figcaption><span class="tag tag-after">ПОСЛЕ · Подфаза 4C-1</span> ${escapeHtml(pair.afterTagCaption)}</figcaption>
          <button type="button" class="shot-btn" data-slide-index="${afterSlideIdx}" aria-label="Увеличить скриншот ПОСЛЕ: ${escapeHtml(pair.title)}">
            <img src="./wave4c1_after/${escapeHtml(pair.file)}" alt="${escapeHtml(pair.title)} — ПОСЛЕ (Подфаза 4C-1)" loading="lazy" />
          </button>
        </figure>
      </div>
    </article>`;
  }).join("\n");

  const summaryTableRows = PAIRS.map((pair, idx) => {
    const keysHtml = pair.findingKeys.map((k) => `<code>${escapeHtml(k)}</code>`).join("<br/>");
    return `
          <tr>
            <td class="num">${idx + 1}</td>
            <td><a href="#pair-${escapeHtml(pair.id)}"><strong>${escapeHtml(pair.module)}</strong></a><br/><span class="muted">${escapeHtml(pair.file)}</span></td>
            <td>${escapeHtml(pair.beforeSummary)}</td>
            <td>${escapeHtml(pair.afterSummary)}</td>
            <td class="keys-cell">${keysHtml}</td>
          </tr>`;
  }).join("\n");

  const findingsTableRows = targetedFindings
    .map((f, idx) => {
      const roleLabel = ROLE_LABELS[f.role] || f.role;
      return `
          <tr>
            <td class="num">${idx + 1}</td>
            <td><code>${escapeHtml(f.key)}</code><br/><span class="muted">${escapeHtml(roleLabel)}</span></td>
            <td>${renderSeverityBadge(f.severity)}</td>
            <td>${escapeHtml(f.zone)}</td>
            <td>${escapeHtml(f.issue)}</td>
          </tr>`;
    })
    .join("\n");

  const uncoveredItems = [
    ...(Array.isArray(sensorsCurrent?.uncoveredScope) ? sensorsCurrent.uncoveredScope : []),
    "В этом отчёте сопоставлены 8 визуально затронутых сценариев 4C-1 на разрешении 1280×720 в светлой теме; тёмная тема (dark), light-b, ширина < 1024px и повторное снятие SequenceUI Hierarchy (audit_hierarchy_screens.mjs, чей код в 4C-1 не менялся) в данный прогон не включались.",
    "Независимая слепая панель критиков (П2/П3) на свежих скриншотах 4C-1 повторно не запускалась — в данной подфазе выполнены полные DOM-сенсоры (П1: 57/57 экранов) и прямая визуальная сверка всех 8 пар «ДО / ПОСЛЕ»; слепая переаттестация запланирована после завершения серии 4C.",
    "Дефекты, отнесённые триажем волны 4Б к этапам 4C-2 (геометрия 720p и обрезка списков), 4C-3 (цветовая семантика, разбор ошибок и терминология) и 4C-4 (иерархия, рамки и шапка S1 «Итерация N / Сложность: N/M»), сознательно остаются открытыми до своих этапов.",
    "Unit/i18n/CSS проверки (138 файлов Vitest, 120 Pytest, audit_i18n_leaks.py) выполнены непосредственно после финальной правки кода 4C-1 до генерации этого отчёта; сам скрипт отчёта код продукта не изменял.",
  ];

  const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ACTRA — Отчёт «ДО / ПОСЛЕ» по подфазе 4C-1</title>
  <style>
    :root {
      --bg: #f1f5f9;
      --card: #ffffff;
      --ink: #0f172a;
      --muted: #475569;
      --border: #cbd5e1;
      --accent: #312e81;
      --accent-soft: #eef2ff;
      --good: #047857;
      --good-bg: #ecfdf5;
      --good-border: #a7f3d0;
      --before: #b91c1c;
      --before-bg: #fef2f2;
      --before-border: #fecaca;
      --warn: #b45309;
      --warn-bg: #fffbeb;
      --warn-border: #fde68a;
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.5;
      padding: 24px 20px 64px;
    }
    .container { max-width: 1460px; margin: 0 auto; }
    .report-header {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 18px;
    }
    h1 { margin: 0 0 6px; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; }
    .subtitle { margin: 0; color: var(--muted); font-size: 14px; max-width: 960px; }
    .verdict-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      background: var(--good-bg);
      color: var(--good);
      border: 1px solid var(--good-border);
      white-space: nowrap;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    @media (max-width: 980px) { .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 600px) { .summary-grid { grid-template-columns: 1fr; } }
    .stat-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
    }
    .stat-label { font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .stat-value { font-size: 24px; font-weight: 700; margin-top: 4px; color: var(--ink); }
    .stat-value.good { color: var(--good); }
    .stat-note { font-size: 12px; color: var(--muted); margin-top: 2px; }
    section.panel {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px 22px;
      margin-bottom: 20px;
    }
    h2 { margin: 0 0 10px; font-size: 18px; font-weight: 700; }
    .lead { margin: 0 0 14px; color: var(--muted); font-size: 14px; }
    .muted { color: var(--muted); font-size: 12px; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 1px 5px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 10px; text-align: left; vertical-align: top; }
    th {
      background: #f8fafc;
      color: var(--muted);
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    td.num { width: 38px; color: var(--muted); font-variant-numeric: tabular-nums; }
    td.keys-cell { white-space: nowrap; }
    td a { color: var(--accent); text-decoration: none; }
    td a:hover { text-decoration: underline; }
    .sev {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }
    .sev-blocker { background: var(--before-bg); color: var(--before); border: 1px solid var(--before-border); }
    .sev-major { background: var(--warn-bg); color: var(--warn); border: 1px solid var(--warn-border); }
    .sev-minor { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }
    .pair-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 18px 20px;
      margin-bottom: 18px;
    }
    .pair-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .pair-header h3 { margin: 0 0 4px; font-size: 16px; font-weight: 700; }
    .pair-sub { font-size: 12px; color: var(--muted); display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .pair-module { font-weight: 700; color: var(--accent); }
    .pair-meta {
      font-size: 12px;
      color: var(--muted);
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 999px;
      padding: 3px 10px;
      white-space: nowrap;
    }
    .finding-chips-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 10px;
    }
    .finding-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 6px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
    }
    .pair-notes { margin: 0 0 14px; padding-left: 18px; color: #334155; font-size: 13px; }
    .pair-notes li { margin-bottom: 4px; }
    .pair-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    @media (max-width: 980px) { .pair-grid { grid-template-columns: 1fr; } }
    figure {
      margin: 0;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #f8fafc;
      overflow: hidden;
    }
    figcaption {
      padding: 8px 12px;
      font-size: 12px;
      font-weight: 600;
      color: #334155;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      gap: 8px;
      background: #ffffff;
    }
    .tag {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    .tag-before { background: var(--before-bg); color: var(--before); border: 1px solid var(--before-border); }
    .tag-after { background: var(--good-bg); color: var(--good); border: 1px solid var(--good-border); }
    .shot-btn {
      display: block;
      width: 100%;
      padding: 0;
      margin: 0;
      border: 0;
      background: transparent;
      cursor: zoom-in;
      line-height: 0;
    }
    .shot-btn:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; }
    figure img { display: block; width: 100%; height: auto; }
    details.accordion {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #ffffff;
      padding: 10px 14px;
    }
    details.accordion summary {
      cursor: pointer;
      font-weight: 600;
      font-size: 14px;
      color: var(--ink);
    }
    details.accordion[open] summary { margin-bottom: 12px; }
    .uncovered ul { margin: 0; padding-left: 20px; font-size: 13px; color: #334155; }
    .uncovered li { margin-bottom: 6px; }
    .lightbox {
      display: none;
      position: fixed;
      inset: 0;
      z-index: 1000;
      background: rgba(15, 23, 42, 0.9);
      padding: 20px;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      gap: 12px;
    }
    .lightbox.open { display: flex; }
    .lightbox-topbar {
      width: min(1280px, 96vw);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      color: #e2e8f0;
      font-size: 13px;
    }
    .lightbox-controls { display: flex; align-items: center; gap: 8px; }
    .lb-btn {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.28);
      background: rgba(255, 255, 255, 0.1);
      color: #ffffff;
      border-radius: 8px;
      padding: 6px 12px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .lb-btn:hover { background: rgba(255, 255, 255, 0.2); }
    .lightbox img {
      max-width: 96vw;
      max-height: 80vh;
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: #ffffff;
    }
    .lightbox-caption {
      color: #f8fafc;
      font-size: 13px;
      font-weight: 600;
      text-align: center;
      max-width: 1120px;
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="report-header">
      <div>
        <h1>ACTRA — Визуальный отчёт «ДО / ПОСЛЕ» по подфазе 4C-1</h1>
        <p class="subtitle">
          Достоверность вердиктов, счётчиков и хронометража: <code>TestUI</code> (L2 и multi-choice),
          <code>S3</code> (итоги 1 и 3 итераций), <code>ClickUI L2</code>, <code>ImageLabelUI</code> (L1 и L2),
          <code>OpenAnswerUI</code> (пошаговый multi-seq) и прогресс-бар <code>S1</code> на <code>1280&times;720</code>.
        </p>
      </div>
      <span class="verdict-pill">DOM-сенсоры: ${totalSensorChecks - totalSensorFindings} / ${totalSensorChecks} PASS</span>
    </header>

    <div class="summary-grid">
      <div class="stat-card">
        <div class="stat-label">Парных экранов ДО / ПОСЛЕ</div>
        <div class="stat-value">${PAIRS.length}</div>
        <div class="stat-note">16 PNG (1280&times;720) в <code>wave4c1_before/</code> и <code>wave4c1_after/</code></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Замечаний волны 4Б (4C-1)</div>
        <div class="stat-value good">${targetedFindings.length}</div>
        <div class="stat-note">${blockerFindingsCount} Blocker &middot; ${majorFindingsCount} Major &middot; ${minorFindingsCount} Minor</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">DOM-сенсоры после 4C-1</div>
        <div class="stat-value good">${totalSensorChecks - totalSensorFindings} / ${totalSensorChecks} PASS</div>
        <div class="stat-note">${currentRunsCount} <code>audit_current_screens</code> + ${wave3bRunsCount} <code>audit_wave3b_screens</code> &rarr; ${totalSensorFindings} замечаний</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Регрессия кода 4C-1</div>
        <div class="stat-value good">Vitest + Pytest + i18n</div>
        <div class="stat-note">138 файлов Vitest (1072 passed, 12 skipped; 4 файла skipped) &middot; 120 Pytest &middot; i18n CI: 0 утечек</div>
      </div>
    </div>

    <section class="panel">
      <h2>Сводка 8 сопоставимых экранов «ДО / ПОСЛЕ»</h2>
      <p class="lead">Клик по любой карточке ниже или нажатие на скриншот открывает режим полного масштаба с переключением клавишами <code>&larr;</code> / <code>&rarr;</code> между версиями «ДО» и «ПОСЛЕ».</p>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Модуль / PNG</th>
            <th>ДО (Волна 4Б)</th>
            <th>ПОСЛЕ (Подфаза 4C-1)</th>
            <th>Ключи 4Б</th>
          </tr>
        </thead>
        <tbody>
          ${summaryTableRows}
        </tbody>
      </table>
    </section>

    <section class="panel">
      <h2>Реестр целевых замечаний волны 4Б, вошедших в 4C-1 (${targetedFindings.length})</h2>
      <p class="lead">Данные извлечены программно из <code>wave4b_critic_reports.json</code> без сокращения уровней критичности.</p>
      <details class="accordion">
        <summary>Показать все ${targetedFindings.length} замечаний слепых критиков (Волна 4Б &rarr; Подфаза 4C-1)</summary>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Ключ / Роль</th>
              <th>Уровень</th>
              <th>Зона экрана</th>
              <th>Замечание критика (Волна 4Б)</th>
            </tr>
          </thead>
          <tbody>
            ${findingsTableRows}
          </tbody>
        </table>
      </details>
    </section>

    ${pairCardsHtml}

    <section class="panel uncovered">
      <h2>Не покрыто гейтом (П5)</h2>
      <ul>
        ${uncoveredItems.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n        ")}
      </ul>
    </section>
  </div>

  <div id="lightbox" class="lightbox" role="dialog" aria-modal="true" aria-label="Увеличенный просмотр скриншота">
    <div class="lightbox-topbar">
      <div id="lightbox-phase"></div>
      <div class="lightbox-controls">
        <button type="button" class="lb-btn" id="lb-prev">&larr; Пред. / ДО</button>
        <button type="button" class="lb-btn" id="lb-next">След. / ПОСЛЕ &rarr;</button>
        <button type="button" class="lb-btn" id="lb-close">Закрыть (Esc)</button>
      </div>
    </div>
    <img id="lightbox-img" src="" alt="" />
    <div id="lightbox-caption" class="lightbox-caption"></div>
  </div>

  <script>
    (function () {
      const SLIDES = ${JSON.stringify(lightboxSlides).replace(/</g, "\\u003c")};
      const box = document.getElementById("lightbox");
      const boxImg = document.getElementById("lightbox-img");
      const boxCaption = document.getElementById("lightbox-caption");
      const boxPhase = document.getElementById("lightbox-phase");
      const prevBtn = document.getElementById("lb-prev");
      const nextBtn = document.getElementById("lb-next");
      const closeBtn = document.getElementById("lb-close");
      let currentIndex = -1;

      function renderSlide(idx) {
        if (!SLIDES.length) return;
        currentIndex = ((idx % SLIDES.length) + SLIDES.length) % SLIDES.length;
        const slide = SLIDES[currentIndex];
        boxImg.src = slide.src;
        boxImg.alt = slide.caption;
        boxCaption.textContent = slide.caption;
        boxPhase.innerHTML = "";
        const badge = document.createElement("span");
        badge.className = "tag " + (slide.phase === "BEFORE" ? "tag-before" : "tag-after");
        badge.textContent = slide.phaseLabel;
        const counter = document.createElement("span");
        counter.style.marginLeft = "8px";
        counter.textContent = (currentIndex + 1) + " / " + SLIDES.length;
        boxPhase.appendChild(badge);
        boxPhase.appendChild(counter);
      }

      function openAt(idx) {
        renderSlide(idx);
        box.classList.add("open");
      }

      function closeBox() {
        box.classList.remove("open");
        boxImg.src = "";
        currentIndex = -1;
      }

      document.querySelectorAll(".shot-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          openAt(Number(btn.dataset.slideIndex || 0));
        });
      });

      prevBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        renderSlide(currentIndex - 1);
      });
      nextBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        renderSlide(currentIndex + 1);
      });
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeBox();
      });
      box.addEventListener("click", (e) => {
        if (e.target === box) closeBox();
      });
      document.addEventListener("keydown", (e) => {
        if (!box.classList.contains("open")) return;
        if (e.key === "Escape") closeBox();
        if (e.key === "ArrowLeft") renderSlide(currentIndex - 1);
        if (e.key === "ArrowRight") renderSlide(currentIndex + 1);
      });
    })();
  </script>
</body>
</html>
`;

  fs.writeFileSync(OUTPUT_HTML, html, "utf8");
  console.log(
    JSON.stringify(
      {
        outputHtml: OUTPUT_HTML,
        bytes: Buffer.byteLength(html, "utf8"),
        pairCount: PAIRS.length,
        targetedFindingsCount: targetedFindings.length,
        totalSensorChecks,
        totalSensorFindings,
      },
      null,
      2
    )
  );
}

main();
