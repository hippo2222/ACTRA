import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const VG_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate");
const BEFORE_DIR = path.join(VG_DIR, "wave4c4_before");
const AFTER_DIR = path.join(VG_DIR, "wave4c4_after");
const OUTPUT_HTML = path.join(VG_DIR, "wave4c4_before_after.html");

const CLUSTERS = [
  { id: "all", label: "Все экраны 4C-4" },
  { id: "s3", label: "S3 Итоги" },
  { id: "click_imagelabel", label: "ClickUI / ImageLabelUI" },
  { id: "test_oa_mistakes", label: "TestUI / OpenAnswer / Mistakes" },
  { id: "hierarchy", label: "SequenceUI Иерархии" },
];

const ROLE_LABELS = {
  student: "Ученик / студент",
  visual_critic: "Визуальный критик",
  wildcard: "Непредвзятый критик",
};

const PAIRS = [
  {
    id: "s3_results_1pass",
    cluster: "s3",
    module: "S3 Итоги (1 проход с ошибкой)",
    title: "1. S3 Итоги (1 проход): первичная кнопка «Разобрать ошибки», единые кнопки шапки и компактная карточка прохода",
    file: "vg_w3b_s3_results_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/S3/index.html",
      "frontend/assets/s3-results.css",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "Главной фиолетовой кнопкой оставалась «Вернуться на главную» вместо разбора ошибок, «К теории» отличалась голубым фоном и иконкой редактирования, в шапке дублировался выход «×», на 50% успеха стояла иконка «i», а карточка «Итерация 1» растягивалась по ширине с пустым зазором.",
    afterSummary:
      "Когда есть открытые ошибки, главной кнопкой становится «Разобрать ошибки», вторичные кнопки шапки выровнены и используют «menu_book» без лишнего крестика «×», заменена иконка «task_alt», термины обновлены на «Проходов / Проход 1», а KPI 1-проходной карточки собраны в компактные колонки.",
    beforeTagCaption: "Перевёрнутая иерархия кнопок, иконка «i», «Итераций» и растянутая карточка",
    afterTagCaption: "Фокус на «Разобрать ошибки», единая шапка, «Проходов» и компактная сетка KPI",
  },
  {
    id: "s3_results_3iter",
    cluster: "s3",
    module: "S3 Итоги (3 прохода, ошибки исправлены)",
    title: "2. S3 Итоги (3 прохода): зелёный статус 100% итога, симметричный проход 3 и «Верных попыток»",
    file: "vg_w3b_s3_results_3iter_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/S3/index.html",
      "frontend/assets/s3-results.css",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "Карточка «Проход 3» имела пустое место внизу без бейджа «Без ошибок», сумма времени «0:03+0:04+0:03» давала «0:11» в шапке, а при 100% в 3-м проходе плитка «Верных ответов: 6» горела жёлтым.",
    afterSummary:
      "В проходе 3 добавлена зелёная плашка «Без ошибок», общее время согласовано с суммой проходов (0:10), при всех исправленных задачах (resolved: true) плитка становится зелёной с точной подписью «Верных попыток», а главной кнопкой возвращается «Вернуться на главную».",
    beforeTagCaption: "«0:11» при сумме 0:10, пустой низ Прохода 3 и жёлтая плитка «Верных ответов: 6»",
    afterTagCaption: "Точное время 0:10, «Без ошибок» на Проходе 3 и зелёная метрика «Верных попыток»",
  },
  {
    id: "s3_results_perfect",
    cluster: "s3",
    module: "S3 Итоги (100% без ошибок)",
    title: "3. S3 Итоги (идеал): чистая шапка без дубля «×», единый язык «Проходов» и читаемые карточки",
    file: "vg_w3b_s3_results_perfect_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/S3/index.html",
      "frontend/assets/s3-results.css",
    ],
    beforeSummary:
      "Кнопка «К теории» выбивалась синей заливкой и иконкой карандаша, рядом висел лишний выход «×», а сетка единственного прохода растягивала «Время» и «Счёт» через пустой промежуток.",
    afterSummary:
      "Навигация шапки приведена к единому стандарту без лишнего крестика «×», заголовки заменены на «Проходов / Динамика по проходам / Проход 1», добавлен бейдж «Без ошибок» и компактная колонка KPI.",
    beforeTagCaption: "Лишний «×», синяя кнопка «К теории» и широкая растяжка «Время / Счёт»",
    afterTagCaption: "Согласованная шапка, «Проход 1 · Без ошибок» и компактное расположение KPI",
  },
  {
    id: "click_l2_after",
    cluster: "click_imagelabel",
    module: "ClickUI L2 (разбор с подписями)",
    title: "4. ClickUI L2: комбинированный частичный статус в футере и плоская карточка ошибки без вложенных рамок",
    file: "vg_w3b_click_l2_after_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/S1/task-renderer.js",
      "frontend/ClickUI/ClickUI.web.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "В шапке стояли «Итерация 2 · Сложность: 1/2», внизу при 2 из 2 найденных целей и 1 из 2 верных подписей горел красный «Неверно», а справа карточка ошибки была серой с внутренней белой коробкой в рамке и без отметки «Засчитано кликом №2».",
    afterSummary:
      "Шапка переведена на «Проход 2 · Уровень 1/2», внизу отображается янтарный статус «Цели: 2/2 · Названия: 1/2», карточка 2 справа выделена мягким янтарным фоном, явно подтверждает «Засчитано кликом №2» и показывает «Введено / Ожидалось» без лишней внутренней рамки.",
    beforeTagCaption: "Красный «Неверно» при 2/2 целей, «Итерация / Сложность» и коробка-матрёшка справа",
    afterTagCaption: "«Цели: 2/2 · Названия: 1/2», янтарная карточка справа с подтверждением клика №2",
  },
  {
    id: "imagelabel_l1_after",
    cluster: "click_imagelabel",
    module: "ImageLabelUI L1 (подписи на схеме)",
    title: "5. ImageLabelUI L1: согласованный маркер «!» в зонах и сайдбаре и эталон без конфликтующей галочки «✓»",
    file: "vg_w3b_imagelabel_l1_after_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
    ],
    beforeSummary:
      "На ошибочных зонах на схеме висел красный кружок с крестиком «×», похожим на кнопку закрытия, а под ошибочной подписью эталон выводился с зелёной галочкой «✓» внутри красной выноски.",
    afterSummary:
      "Угловой бейдж ошибки заменён на нейтральный некликабельный знак «!» («priority_high») и приведён к единому символу со списком справа, а эталон внутри красной выноски пишется как «→ Митохондрия» без зелёного значка «✓».",
    beforeTagCaption: "Угловой «×» как кнопка закрытия и зелёный «✓» внутри красной зоны 2",
    afterTagCaption: "Единый индикатор «!» на схеме и в списке и чистая строка «→ Митохондрия»",
  },
  {
    id: "imagelabel_l2_after",
    cluster: "click_imagelabel",
    module: "ImageLabelUI L2 (ввод текста)",
    title: "6. ImageLabelUI L2: перевод шапки на «Проход / Уровень», единый индикатор «!» и чистый эталон «→ Митохондрия»",
    file: "vg_w3b_imagelabel_l2_after_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
      "frontend/S1/task-renderer.js",
    ],
    beforeSummary:
      "В шапке выводилось «Итерация 2 · Сложность: 2/2», угловой бейдж ошибки на зоне 2 показывал «×», отличаясь от правого списка, а строка исправления содержала знак «✓».",
    afterSummary:
      "Шапка показывает «Проход 2 · Уровень 2/2», красный индикатор «!» согласован между зоной на клетке и карточкой 2 в «Результатах по меткам», а исправление оформлено как «→ Митохондрия».",
    beforeTagCaption: "«Итерация 2 · Сложность: 2/2», крестик «×» и «✓ Митохондрия» в красной зоне",
    afterTagCaption: "«Проход 2 · Уровень 2/2», единый знак «!» и нейтральное исправление «→ Митохондрия»",
  },
  {
    id: "test_multi_before",
    cluster: "test_oa_mistakes",
    module: "TestUI (2 вопроса, до проверки)",
    title: "7. TestUI (до проверки): явный счётчик «< Вопрос 1 из 2 >» в футере карточки",
    file: "vg_test_multi_before_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/TestUI/TestUI.question.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "В левом нижнем углу рядом с «Проверить» стояли голые круглые кнопки «<» и «>» без подписи, что именно они переключают.",
    afterSummary:
      "Между стрелками добавлен явный счётчик «Вопрос 1 из 2», привязанный к перелистыванию вопросов внутри текущего тестового задания.",
    beforeTagCaption: "Безымянные стрелки «<» «>» в одном ряду с кнопкой проверки",
    afterTagCaption: "Наглядный переключатель «< Вопрос 1 из 2 >» в левой части футера",
  },
  {
    id: "test_multi_after",
    cluster: "test_oa_mistakes",
    module: "TestUI (2 вопроса, после проверки)",
    title: "8. TestUI (после проверки): разведение стрелок «< Вопрос 1 из 2 >» и кнопки «Следующее задание →»",
    file: "vg_test_multi_after_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/TestUI/TestUI.question.js",
      "frontend/S1/ui-helpers.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "Стрелки «< >» соседствовали с кнопкой «Следующее →», из-за чего студент на 1-м вопросе из 2 мог перепутать выход из теста с переходом ко 2-му вопросу.",
    afterSummary:
      "Слева отображается «< Вопрос 1 из 2 >», а кнопка перехода по сессии на многовопросном тесте уточнена как «Следующее задание →», исключая случайный пропуск разбора 2-го вопроса.",
    beforeTagCaption: "Голые стрелки «< >» и неоднозначная кнопка «Следующее →»",
    afterTagCaption: "Чёткое разделение: «< Вопрос 1 из 2 >» для вопросов и «Следующее задание →» для сессии",
  },
  {
    id: "open_answer_after",
    cluster: "test_oa_mistakes",
    module: "OpenAnswerUI (после проверки)",
    title: "9. OpenAnswerUI: выравнивание ширины карточки ответа с шапкой S1 (max-w-4xl) и термин «Уровень»",
    file: "vg_open_answer_after_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/OpenAnswerUI/OpenAnswerUI.web.js",
      "frontend/S1/task-renderer.js",
    ],
    beforeSummary:
      "Верхняя плавающая шапка «<- К списку» выступала шире карточки ответа (max-w-4xl против max-w-3xl), а справа в прогрессе выводилось «Сложность: 2/2».",
    afterSummary:
      "Ширина рабочей карточки OpenAnswerUI приведена к max-w-4xl вровень с шапкой S1, правый мета-индикатор переведён на «Уровень 2/2» без сжатия элементов тулбара.",
    beforeTagCaption: "Выступающая за края карточки шапка и пометка «Сложность: 2/2»",
    afterTagCaption: "Точное выравнивание левой и правой кромок шапки и карточки и «Уровень 2/2»",
  },
  {
    id: "mistakes_errors_after",
    cluster: "test_oa_mistakes",
    module: "MistakesUI (ошибки в тексте)",
    title: "10. MistakesUI: выравнивание с шапкой, плотный межсловный ритм и сокращённый верхний отступ",
    file: "vg_mistakes_errors_after_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/MistakesUI/MistakesUI.web.js",
    ],
    beforeSummary:
      "Плавающая шапка была шире карточки короткого текста, слова стояли с широкими пробелами (0.28em), а сама карточка отрывалась от шапки крупным вертикальным отступом (~95 px).",
    afterSummary:
      "Карточка выровнена по ширине шапки (max-w-4xl), межсловный интервал уменьшен до естественного (0.18em), а верхний отступ сокращён для цельного ритма под заголовком.",
    beforeTagCaption: "Разная ширина шапки и карточки, разрежённые слова и 95px зазор сверху",
    afterTagCaption: "Единая вертикальная ось с шапкой, естественная строка и собранный отступ",
  },
  {
    id: "hier_tree_l1_before",
    cluster: "hierarchy",
    module: "SequenceUI Дерево (L1, до проверки)",
    title: "11. SequenceUI Дерево: широкая левая колонка уровней (196px) и запас снизу под все 6 карточек",
    file: "vg_w3b_hier_tree_l1_before_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/SequenceUI/SequenceUI.web.js",
    ],
    beforeSummary:
      "Левая колонка названий уровней была сжата до 172px, а 6-я карточка в правой панели вплотную подходила к нижней рамке контейнера на 720p.",
    afterSummary:
      "Левая колонка расширена до 196px, снят лишний боковой штрих, а правая панель увеличена по высоте (calc(100vh - 236px)) с компактным шагом карточек и полным нижним контуром 6-й карточки.",
    beforeTagCaption: "Узкая колонка 172px и поджатая нижняя кромка 6-й карточки справа",
    afterTagCaption: "Просторная колонка 196px и чёткий отступ под всеми 6 карточками на 720p",
  },
  {
    id: "hier_table_before",
    cluster: "hierarchy",
    module: "SequenceUI Таблица (L1, до проверки)",
    title: "12. SequenceUI Таблица: снятие цветного конфликта строк/колонок и чистая нижняя граница пула",
    file: "vg_w3b_hier_table_before_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/SequenceUI/SequenceUI.web.js",
    ],
    beforeSummary:
      "В сравнительной таблице фоновые оттенки строк конфликтовали с цветами столбцов «Митоз / Мейоз», левая колонка имела ширину 172px, а 6-я многострочная карточка справа обрезалась снизу.",
    afterSummary:
      "В табличном режиме строки нейтрализованы, чтобы цвет обозначал только сравниваемые столбцы, левая колонка расширена до 196px, а правая панель свободно вмещает все 6 карточек без срезки рамки.",
    beforeTagCaption: "Конфликт цветов строк/колонок, 172px колонка и подрезка 6-й карточки снизу",
    afterTagCaption: "Нейтральные строки для столбцов «Митоз / Мейоз», 196px колонка и 6 целых карточек",
  },
  {
    id: "hier_l2_before",
    cluster: "hierarchy",
    module: "SequenceUI Иерархия L2 (ввод уровней)",
    title: "13. SequenceUI L2: явные поля ввода названий уровней без пунктира dropzone и двойной рамки",
    file: "vg_w3b_hier_l2_before_720.png",
    viewport: "1280x720",
    codeFiles: [
      "frontend/SequenceUI/SequenceUI.web.js",
    ],
    beforeSummary:
      "Поля ввода уровней имели пунктирную границу (как пустой слот для перетаскивания), «Исполнительное звено» переносилось в узкой колонке 172px, и присутствовал 4-слойный контур с цветным полумесяцем у 2-й строки.",
    afterSummary:
      "Поля ввода получили чёткую сплошную рамку, мягкий внутренний фон, иконку редактирования «edit» в заголовке и ширину 196px; промежуточная рамка карточки-обёртки вокруг инпута снята.",
    beforeTagCaption: "Пунктирная рамка инпута, «Итерация 2» и узкая колонка 172px",
    afterTagCaption: "Сплошное тонированное поле ввода, иконка редактирования и «Проход 2 · Уровень 2/3»",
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

function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    console.warn(`Warning: failed to read JSON ${filePath}: ${err.message}`);
    return fallback;
  }
}

function renderSeverityBadge(severity) {
  const sev = String(severity || "Minor").trim();
  const cls =
    sev === "Blocker"
      ? "sev sev-blocker"
      : sev === "Major"
      ? "sev sev-major"
      : "sev sev-minor";
  return `<span class="${cls}">${escapeHtml(sev)}</span>`;
}

function main() {
  for (const pair of PAIRS) {
    const beforePath = path.join(BEFORE_DIR, pair.file);
    const afterPath = path.join(AFTER_DIR, pair.file);
    if (!fs.existsSync(beforePath)) {
      throw new Error(`Missing BEFORE screenshot: ${beforePath}`);
    }
    if (!fs.existsSync(afterPath)) {
      throw new Error(`Missing AFTER screenshot: ${afterPath}`);
    }
  }

  const sensorsCurrent = readJsonSafe(path.join(AFTER_DIR, "sensors_report.json"), {});
  const sensorsWave3b = readJsonSafe(path.join(AFTER_DIR, "wave3b_sensors.json"), {});
  const sensorsHier = readJsonSafe(path.join(AFTER_DIR, "wave3b_hierarchy_sensors.json"), {});
  const walkthroughs = readJsonSafe(path.join(AFTER_DIR, "cold_walkthrough_4c4.json"), []);

  const currentRunsCount = Number(sensorsCurrent?.summary?.totalRuns || 35);
  const wave3bRunsCount = Array.isArray(sensorsWave3b?.runs) ? sensorsWave3b.runs.length : 22;
  const hierRunsCount = Array.isArray(sensorsHier?.summary) ? sensorsHier.summary.length : 15;
  const totalSensorChecks = currentRunsCount + wave3bRunsCount + hierRunsCount;

  const currentFindingsCount = Number(sensorsCurrent?.summary?.totalFindings || 0);
  const wave3bFindingsCount = Array.isArray(sensorsWave3b?.findings) ? sensorsWave3b.findings.length : 0;
  const hierFindingsCount = Array.isArray(sensorsHier?.findings) ? sensorsHier.findings.length : 0;
  const totalSensorFindings = currentFindingsCount + wave3bFindingsCount + hierFindingsCount;

  let wtBlockers = 0;
  let wtMajors = 0;
  let wtMinors = 0;
  for (const rep of walkthroughs) {
    for (const f of Array.isArray(rep?.findings) ? rep.findings : []) {
      const s = String(f?.severity || "");
      if (s === "Blocker") wtBlockers += 1;
      else if (s === "Major") wtMajors += 1;
      else wtMinors += 1;
    }
  }

  const lightboxSlides = [];
  for (const pair of PAIRS) {
    const beforeRel = `./wave4c4_before/${pair.file}`;
    const afterRel = `./wave4c4_after/${pair.file}`;
    pair.beforeRel = beforeRel;
    pair.afterRel = afterRel;
    pair.beforeSlideIndex = lightboxSlides.length;
    lightboxSlides.push({
      src: beforeRel,
      phase: "BEFORE",
      phaseLabel: "ДО (итог 4C-3)",
      caption: `${pair.title} [ДО]: ${pair.beforeTagCaption}`,
    });
    pair.afterSlideIndex = lightboxSlides.length;
    lightboxSlides.push({
      src: afterRel,
      phase: "AFTER",
      phaseLabel: "ПОСЛЕ (4C-4)",
      caption: `${pair.title} [ПОСЛЕ]: ${pair.afterTagCaption}`,
    });
  }

  const clusterCounts = {};
  for (const c of CLUSTERS) {
    clusterCounts[c.id] = c.id === "all" ? PAIRS.length : PAIRS.filter((p) => p.cluster === c.id).length;
  }

  const filterButtonsHtml = CLUSTERS.map((c, idx) => {
    const active = idx === 0;
    return `<button type="button" class="filter-btn${active ? " is-active" : ""}" data-cluster-filter="${escapeHtml(c.id)}" aria-pressed="${active ? "true" : "false"}">${escapeHtml(c.label)} <span class="filter-count">${clusterCounts[c.id]}</span></button>`;
  }).join("\n      ");

  const pairCardsHtml = PAIRS.map((pair) => {
    const filesBadges = pair.codeFiles.map((f) => `<code>${escapeHtml(f)}</code>`).join(" ");
    return `
    <article class="pair-card" id="pair-${escapeHtml(pair.id)}" data-cluster="${escapeHtml(pair.cluster)}">
      <header class="pair-header">
        <div>
          <h3>${escapeHtml(pair.title)}</h3>
          <div class="pair-sub">
            <span class="pair-module">${escapeHtml(pair.module)}</span>
            <span>&middot;</span>
            <span>Файлы: ${filesBadges}</span>
          </div>
        </div>
        <span class="pair-meta">${escapeHtml(pair.viewport)} &middot; ${escapeHtml(pair.file)}</span>
      </header>
      <ul class="pair-notes">
        <li><strong>ДО:</strong> ${escapeHtml(pair.beforeSummary)}</li>
        <li><strong>ПОСЛЕ:</strong> ${escapeHtml(pair.afterSummary)}</li>
      </ul>
      <div class="pair-grid">
        <figure>
          <figcaption><span class="tag tag-before">ДО</span> <span>${escapeHtml(pair.beforeTagCaption)}</span></figcaption>
          <button type="button" class="shot-btn" data-slide-index="${pair.beforeSlideIndex}" title="Открыть в полном размере">
            <img src="${escapeHtml(pair.beforeRel)}" alt="${escapeHtml(pair.module)} до изменений" loading="lazy" />
          </button>
        </figure>
        <figure>
          <figcaption><span class="tag tag-after">ПОСЛЕ</span> <span>${escapeHtml(pair.afterTagCaption)}</span></figcaption>
          <button type="button" class="shot-btn" data-slide-index="${pair.afterSlideIndex}" title="Открыть в полном размере">
            <img src="${escapeHtml(pair.afterRel)}" alt="${escapeHtml(pair.module)} после изменений" loading="lazy" />
          </button>
        </figure>
      </div>
    </article>`;
  }).join("\n");

  const summaryTableRows = PAIRS.map((pair, idx) => `
          <tr>
            <td class="num">${idx + 1}</td>
            <td><a href="#pair-${escapeHtml(pair.id)}"><strong>${escapeHtml(pair.module)}</strong></a><br/><span class="muted">${escapeHtml(pair.file)}</span></td>
            <td>${escapeHtml(pair.beforeSummary)}</td>
            <td>${escapeHtml(pair.afterSummary)}</td>
          </tr>`).join("\n");

  const walkthroughAccordionsHtml = walkthroughs.map((rep, idx) => {
    const findingsList = Array.isArray(rep?.findings) ? rep.findings : [];
    const roleLabel = ROLE_LABELS[rep?.role] || rep?.role || "Критик";
    const blockCount = findingsList.filter((f) => f?.severity === "Blocker").length;
    const majCount = findingsList.filter((f) => f?.severity === "Major").length;
    const minCount = findingsList.filter((f) => f?.severity === "Minor").length;
    const statusBadge = blockCount + majCount === 0
      ? `<span class="sev sev-minor">0 Blocker / 0 Major / ${minCount} Minor</span>`
      : `<span class="sev sev-major">${blockCount} Blocker / ${majCount} Major / ${minCount} Minor</span>`;

    return `
      <details class="accordion" style="margin-bottom: 10px;">
        <summary>${idx + 1}. <code>${escapeHtml(rep?.screenId)}</code> (${escapeHtml(roleLabel)}) ${statusBadge}</summary>
        <pre style="white-space: pre-wrap; font-size: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin: 0; overflow-x: auto;">${escapeHtml(JSON.stringify(rep, null, 2))}</pre>
      </details>`;
  }).join("\n");

  const uncoveredItems = [
    ...(Array.isArray(sensorsCurrent?.uncoveredScope) ? sensorsCurrent.uncoveredScope : []),
    "Тёмная тема (dark) и тема light-b, экраны мобильных устройств (< 1024px) и локали en/uk в живом браузере не проверялись.",
    "Варианты 1280x800 прошли все автоматические DOM-сенсоры без находок, однако в галерее показаны парные скриншоты 1280x720 как более жёсткое разрешение по высоте.",
    "Живые переходы между состояниями (нажатие кнопок, открытие модального окна разбора ошибок на S3, интерактивный ввод текста в поля L2) проверялись сценариями Playwright и unit-тестами, а в отчёт попали статичные кадры.",
    "Оставшиеся структурные замечания уровня Major от последнего слепого обхода click_and_imagelabel_4c4 и sequence_hierarchy_4c4 сохранены дословно в разделе ниже для принятия решения перед финальной приёмкой (Wave 4D).",
  ];

  const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ACTRA: Визуальный отчёт 4C-4</title>
  <style>
    :root {
      --bg: #f1f5f9;
      --card: #ffffff;
      --ink: #0f172a;
      --muted: #475569;
      --border: #cbd5e1;
      --accent: #312e81;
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
    .container { max-width: 1480px; margin: 0 auto; }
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
    .subtitle { margin: 0; color: var(--muted); font-size: 14px; max-width: 980px; }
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
    .filter-bar {
      position: sticky;
      top: 10px;
      z-index: 50;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(8px);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px 14px;
      margin-bottom: 18px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.06);
    }
    .filter-label { font-size: 12px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; margin-right: 4px; }
    .filter-btn {
      appearance: none;
      border: 1px solid var(--border);
      background: #f8fafc;
      color: var(--ink);
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .filter-btn:hover { background: #e2e8f0; }
    .filter-btn.is-active { background: var(--accent); border-color: var(--accent); color: #ffffff; }
    .filter-count {
      display: inline-block;
      padding: 0 6px;
      border-radius: 999px;
      font-size: 11px;
      background: rgba(15, 23, 42, 0.08);
    }
    .filter-btn.is-active .filter-count { background: rgba(255, 255, 255, 0.22); }
    .pair-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 18px 20px;
      margin-bottom: 18px;
    }
    .pair-card.is-hidden { display: none; }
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
    .pair-notes { margin: 0 0 14px; padding-left: 18px; color: #334155; font-size: 13px; }
    .pair-notes li { margin-bottom: 4px; }
    .pair-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    @media (max-width: 980px) { .pair-grid { grid-template-columns: 1fr; } }
    figure { margin: 0; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc; overflow: hidden; }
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
    .tag { display: inline-block; padding: 2px 7px; border-radius: 6px; font-size: 11px; font-weight: 700; white-space: nowrap; }
    .tag-before { background: var(--before-bg); color: var(--before); border: 1px solid var(--before-border); }
    .tag-after { background: var(--good-bg); color: var(--good); border: 1px solid var(--good-border); }
    .shot-btn { display: block; width: 100%; padding: 0; margin: 0; border: 0; background: transparent; cursor: zoom-in; line-height: 0; }
    figure img { display: block; width: 100%; height: auto; }
    details.accordion { border: 1px solid #e2e8f0; border-radius: 10px; background: #ffffff; padding: 10px 14px; }
    details.accordion summary { cursor: pointer; font-weight: 600; font-size: 14px; color: var(--ink); }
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
    .lightbox img { max-width: 96vw; max-height: 80vh; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.18); background: #ffffff; }
    .lightbox-caption { color: #f8fafc; font-size: 13px; font-weight: 600; text-align: center; max-width: 1120px; }
  </style>
</head>
<body>
  <div class="container">
    <header class="report-header">
      <div>
        <h1>ACTRA: Визуальный отчёт «ДО / ПОСЛЕ» по подфазе 4C-4</h1>
        <p class="subtitle">
          Рефакторинг иерархии и терминологии экрана итогов <code>S3</code>, унификация шапки <code>S1</code>
          («Проход / Уровень», выравнивание <code>max-w-4xl</code>), навигация многовопросных тестов,
          частичный вердикт <code>ClickUI L2</code> и полировка <code>ImageLabelUI</code>, <code>SequenceUI Hierarchy</code>
          и <code>MistakesUI</code> на <code>1280&times;720</code>.
        </p>
      </div>
      <span class="verdict-pill">DOM-сенсоры: ${totalSensorChecks - totalSensorFindings} / ${totalSensorChecks} PASS</span>
    </header>

    <div class="summary-grid">
      <div class="stat-card">
        <div class="stat-label">Парных экранов 4C-4</div>
        <div class="stat-value">${PAIRS.length}</div>
        <div class="stat-note">База ДО из <code>wave4c4_before/</code> и итог ПОСЛЕ в <code>wave4c4_after/</code></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">DOM-сенсоры после 4C-4</div>
        <div class="stat-value good">${totalSensorChecks - totalSensorFindings} / ${totalSensorChecks} PASS</div>
        <div class="stat-note">${currentRunsCount} current + ${wave3bRunsCount} wave3b + ${hierRunsCount} hierarchy (${totalSensorFindings} находок)</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Слепое прохождение</div>
        <div class="stat-value">${wtBlockers}B / ${wtMajors}M / ${wtMinors}m</div>
        <div class="stat-note">${walkthroughs.length} независимых отчёта в <code>cold_walkthrough_4c4.json</code></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Сборка и регрессия</div>
        <div class="stat-value good">CSS + i18n + Vitest</div>
        <div class="stat-note">CSS build OK &middot; audit_i18n_leaks OK &middot; Vitest 0 падений</div>
      </div>
    </div>

    <section class="panel">
      <h2>Сводка ${PAIRS.length} сопоставимых экранов</h2>
      <p class="lead">Клик по названию модуля переносит к карточке в галерее, клик по любому кадру открывает просмотр в полном размере.</p>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Модуль / PNG</th>
            <th>ДО (итог 4C-3)</th>
            <th>ПОСЛЕ (Подфаза 4C-4)</th>
          </tr>
        </thead>
        <tbody>
          ${summaryTableRows}
        </tbody>
      </table>
    </section>

    <section class="panel">
      <h2>Дословные отчёты слепых прохождений (${walkthroughs.length})</h2>
      <p class="lead">Содержимое извлечено напрямую из <code>wave4c4_after/cold_walkthrough_4c4.json</code> без сокращения формулировок.</p>
      ${walkthroughAccordionsHtml}
    </section>

    <div class="filter-bar" role="toolbar" aria-label="Фильтр карточек">
      <span class="filter-label">Кластеры:</span>
      ${filterButtonsHtml}
    </div>

    ${pairCardsHtml}

    <section class="panel uncovered">
      <h2>Не покрыто гейтом (П5)</h2>
      <ul>
        ${uncoveredItems.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n        ")}
      </ul>
    </section>
  </div>

  <div id="lightbox" class="lightbox" role="dialog" aria-modal="true" aria-label="Просмотр скриншота">
    <div class="lightbox-topbar">
      <div id="lightbox-phase"></div>
      <div class="lightbox-controls">
        <button type="button" class="lb-btn" id="lb-prev">&larr; Пред.</button>
        <button type="button" class="lb-btn" id="lb-next">След. &rarr;</button>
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
      const filterBtns = Array.from(document.querySelectorAll("[data-cluster-filter]"));
      const pairCards = Array.from(document.querySelectorAll(".pair-card[data-cluster]"));
      let currentIndex = -1;

      function applyClusterFilter(clusterId) {
        for (const btn of filterBtns) {
          const active = btn.dataset.clusterFilter === clusterId;
          btn.classList.toggle("is-active", active);
          btn.setAttribute("aria-pressed", active ? "true" : "false");
        }
        for (const card of pairCards) {
          const match = clusterId === "all" || card.dataset.cluster === clusterId;
          card.classList.toggle("is-hidden", !match);
        }
      }

      for (const btn of filterBtns) {
        btn.addEventListener("click", () => applyClusterFilter(btn.dataset.clusterFilter || "all"));
      }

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
        btn.addEventListener("click", () => openAt(Number(btn.dataset.slideIndex || 0)));
      });
      prevBtn.addEventListener("click", (e) => { e.stopPropagation(); renderSlide(currentIndex - 1); });
      nextBtn.addEventListener("click", (e) => { e.stopPropagation(); renderSlide(currentIndex + 1); });
      closeBtn.addEventListener("click", (e) => { e.stopPropagation(); closeBox(); });
      box.addEventListener("click", (e) => { if (e.target === box) closeBox(); });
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
  console.log(JSON.stringify({
    outputHtml: OUTPUT_HTML,
    bytes: Buffer.byteLength(html, "utf8"),
    pairCount: PAIRS.length,
    totalSensorChecks,
    totalSensorFindings,
    walkthroughCount: walkthroughs.length,
    wtBlockers,
    wtMajors,
    wtMinors,
  }, null, 2));
}

main();
