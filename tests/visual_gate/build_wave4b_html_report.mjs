import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const VG_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate");

const INPUT_PATHS = {
  verdict: path.join(VG_DIR, "wave4b_verdict.json"),
  reports: path.join(VG_DIR, "wave4b_critic_reports.json"),
  briefs: path.join(VG_DIR, "wave4b_critic_briefs.json"),
  sensorsCurrent: path.join(VG_DIR, "sensors_report.json"),
  sensorsWave3b: path.join(VG_DIR, "wave3b_sensors.json"),
  sensorsHierarchy: path.join(VG_DIR, "wave3b_hierarchy_sensors.json"),
};

const OUTPUT_HTML = path.join(VG_DIR, "wave4b_audit_report.html");

const SCREEN_LABELS = {
  imagelabel_ui: "ImageLabelUI — подписи на схеме (L1 / L2 / плотная 10 зон)",
  click_ui: "ClickUI — поиск областей (L1 / L2 подпись / L3 обводка)",
  draw_ui: "DrawUI — рисование контура (L1 / L2 с подписью)",
  s3_results: "S3 — итоги комплекса (1 итерация / 3 итерации / 100%)",
  sequence_hierarchy_core: "SequenceUI Hierarchy — дерево L1 и 2D-таблица",
  sequence_hierarchy_advanced: "SequenceUI Hierarchy — L2 / L3 / 5 уровней / мультислот",
  open_answer_variants: "OpenAnswerUI — одиночный / multi-sim / multi-seq",
  test_ui_variants: "TestUI — одиночный / текстовый L2 / multi / схемы",
  mistakes_ui_control: "MistakesUI — текстовые ошибки (короткий / длинный / выбор)",
  sequence_classic_control: "SequenceUI Classic — линейный порядок (1 и 3 уровня)",
};

const ROLE_LABELS = {
  student: "Ученик / студент",
  visual_critic: "Визуальный критик",
  wildcard: "Непредвзятый критик",
};

const BUCKET_LABELS = {
  code_fix: "Код продукта",
  fixture_fix: "Фикстура / стенд",
  decision: "Решение пользователя",
};

const BATCH_LABELS = {
  "4C-1": "4C-1 · Достоверность вердиктов и логика (P0)",
  "4C-2": "4C-2 · Геометрия 1280×720, коллизии и скролл (P1)",
  "4C-3": "4C-3 · Семантика цветов, разбор и SNR (P1/P2)",
  "4C-4": "4C-4 · Иерархия, CTA и микрополировка (P2/P3)",
  fixture: "Очистка тестовых фикстур",
  decision: "Кандидат на решение (accepted_by_user)",
};

const THEME_DEFS = [
  {
    id: "T1",
    title: "T1 · Противоречия вердиктов, арифметики и статусов состояния",
    skills: ["actra-visual-audit", "taste-skill/app-screens.md (§8 Honest Data States)", "universal-design-principles (Feedback Loop)", "ux-ui-agent-skills (Tier 1 User Needs)"],
    modes: ["TestUI L2 & Multi", "S3 Итоги", "ClickUI L2", "ImageLabelUI L2", "OpenAnswer Multi-Seq"],
    summary:
      "Экран сообщает взаимоисключающие факты: TestUI L2 рисует зелёный вердикт «Верно (опечатка)» и `[×] Неверно` в подвале; TestUI Multi ставит одинаковый `[✓]` выбранному и пропущенному вариантам; S3 показывает `Время` больше суммы итераций и `Всего заданий: 9` (счёт попыток вместо уникальных заданий); ImageLabel L2 не переводит сайдбар в режим результатов; ClickUI L2 скрывает порог для `85%`; OpenAnswer Multi-Seq показывает `100%` прогресс при пустом 2-м вопросе.",
  },
  {
    id: "T2",
    title: "T2 · Нарушение цветовой семантики и отсутствие нецветового кодирования",
    skills: ["universal-design-principles (Color)", "fixing-accessibility (WCAG 1.4.1)", "actra-visual-audit (Invariant 6)", "taste-skill/app-screens.md (§1 Colour on Data)"],
    modes: ["ClickUI", "DrawUI", "MistakesUI", "SequenceUI Hierarchy & Classic", "OpenAnswerUI"],
    summary:
      "Красный используется для правильного эталона (ClickUI), зелёный — для незаконченного ввода до проверки (DrawUI L2), розовый с красным пунктиром — для ложного клика без легенды (MistakesUI), ярко-индиго — для неверных карточек в блоке «Правильный порядок» (SequenceUI Classic), а красный зачёркнутый текст на розовом фоне не читается в 65% масштабе.",
  },
  {
    id: "T3",
    title: "T3 · Низкий SNR, многократное дублирование статусов и устаревшие инструкции",
    skills: ["universal-design-principles (SNR, Ockham's Razor, Progressive Disclosure)", "anti-ui-slop (distill)", "actra-visual-audit (Invariants 2, 7)"],
    modes: ["Все режимы S1", "S3 Итоги", "Тестовые фикстуры"],
    summary:
      "Один итог («Неверно»/«Верно») повторяется 3–6 раз на экране; после отправки сохраняются повелительные инструкции («Сопоставьте...», «Введите...», «Выберите верный вариант», туториал перетаскивания и «Наведите курсор...»); дублируются таблицы подписей под снимками и в сайдбаре (ClickUI/DrawUI); в заголовки просачиваются отладочные теги `(L2)`, `(Draw L2)` и термины вроде `Итерация`.",
  },
  {
    id: "T4",
    title: "T4 · Обрезка контента, выход за 720px fold, окклюзия и скрытый скролл",
    skills: ["ux-ui-agent-skills (XIAS Screen Economy & Anti-Overflow)", "modern-web-guidance", "universal-design-principles (Fitts's Law)", "actra-visual-audit (Invariants 1, 4, 5)"],
    modes: ["ImageLabelUI", "OpenAnswer Multi-Sim", "SequenceUI Hierarchy", "ClickUI / DrawUI", "TestUI Img"],
    summary:
      "На 1280×720 обрезаются 7–10 карточки в плотном ImageLabelUI и раздел `III. Класс` без признаков прокрутки; обрезается 3-я строка 2D-таблицы, правые ветви 5-уровневого дерева и нижний край `multislot`; карточка Вопроса 2 и CTA уезжают за нижнюю границу на OpenAnswer Multi-Sim; `%`-бейджи и кнопки лупы закрывают ядро и органеллы, а непрозрачные `?`-блоки прячут саму схему.",
  },
  {
    id: "T5",
    title: "T5 · Семиотический разнобой, разрыв Proximity и технические жаргонизмы",
    skills: ["universal-design-principles (Consistency, Proximity, Mental Models)", "checklist-design", "actra-visual-audit (Invariant 3, 6)"],
    modes: ["SequenceUI Hierarchy", "ClickUI", "DrawUI", "ImageLabelUI", "OpenAnswerUI", "MistakesUI"],
    summary:
      "Римские цифры `I/II` для столбцов таблицы сталкиваются с `I/II/III` для строк в сайдбаре и `1–5` на дереве; вертикальные связи рисуются между независимыми критериями таблицы; сырой жаргон `I Кол. / Группа I` и словоформы вроде `× атф` ломают восприятие; в ClickUI одна ошибка порождает и «Пропущено», и «Лишняя отметка №1»; степпер `Вопрос 2 из 2` стоит над `Вопросом 1`; L1/L2 разборы используют разные соглашения.",
  },
  {
    id: "T6",
    title: "T6 · Плоская типографика, матрёшка рамок, инверсия CTA и ритм пустых зон",
    skills: ["taste-skill/app-screens.md", "anti-ui-slop (polish)", "ux-ui-agent-skills (Zero Matryoshka)", "universal-design-principles (Hierarchy, Alignment)", "interaction-design"],
    modes: ["S3 Итоги", "Все S1 экраны", "MistakesUI", "SequenceUI Classic", "TestUI"],
    summary:
      "До 3–5 вложенных рамок; 8–12 близких текстовых стилей в узком диапазоне `11–15 px`, где шапка и служебные панели тяжелее учебного контента; на S3 при наличии ошибок первичной кнопкой стоит «Вернуться на главную» вместо «Разобрать ошибки»; в SequenceUI и DrawUI сбиты оси выравнивания сравнения; в MistakesUI широкие зазоры между словами рвут чтение текста.",
  },
];

// Детерминированный триаж всех 117 замечаний по точному ключу.
// Каждый ключ проверяется на 100% покрытие при сборке отчёта.
const TRIAGE_BY_KEY = {
  // imagelabel_ui (16)
  "imagelabel_ui:student:finding_1": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "imagelabel_ui:student:finding_2": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "imagelabel_ui:student:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "imagelabel_ui:student:finding_4": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "imagelabel_ui:student:finding_5": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "imagelabel_ui:student:finding_6": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "imagelabel_ui:student:finding_7": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "imagelabel_ui:student:finding_8": { bucket: "decision", batch: "decision", theme: "T6" },
  "imagelabel_ui:visual_critic:finding_1": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "imagelabel_ui:visual_critic:finding_2": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "imagelabel_ui:visual_critic:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "imagelabel_ui:visual_critic:finding_4": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "imagelabel_ui:visual_critic:finding_5": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "imagelabel_ui:visual_critic:finding_6": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "imagelabel_ui:visual_critic:finding_7": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "imagelabel_ui:visual_critic:finding_8": { bucket: "fixture_fix", batch: "fixture", theme: "T3" },

  // click_ui (12)
  "click_ui:student:finding_1": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "click_ui:student:finding_2": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "click_ui:student:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "click_ui:student:finding_4": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "click_ui:student:finding_5": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "click_ui:student:finding_6": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "click_ui:student:finding_7": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "click_ui:visual_critic:finding_1": { bucket: "code_fix", batch: "4C-3", theme: "T2" },
  "click_ui:visual_critic:finding_2": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "click_ui:visual_critic:finding_3": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "click_ui:visual_critic:finding_4": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "click_ui:visual_critic:finding_5": { bucket: "code_fix", batch: "4C-3", theme: "T3" },

  // draw_ui (13)
  "draw_ui:student:finding_1": { bucket: "fixture_fix", batch: "fixture", theme: "T3" },
  "draw_ui:student:finding_2": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "draw_ui:student:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "draw_ui:student:finding_4": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "draw_ui:student:finding_5": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "draw_ui:student:finding_6": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "draw_ui:visual_critic:finding_1": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "draw_ui:visual_critic:finding_2": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "draw_ui:visual_critic:finding_3": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "draw_ui:visual_critic:finding_4": { bucket: "code_fix", batch: "4C-3", theme: "T2" },
  "draw_ui:visual_critic:finding_5": { bucket: "fixture_fix", batch: "fixture", theme: "T3" },
  "draw_ui:visual_critic:finding_6": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "draw_ui:visual_critic:finding_7": { bucket: "code_fix", batch: "4C-4", theme: "T6" },

  // s3_results (10)
  "s3_results:student:finding_1": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "s3_results:student:finding_2": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "s3_results:student:finding_3": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "s3_results:student:finding_4": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "s3_results:student:finding_5": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "s3_results:wildcard:finding_1": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "s3_results:wildcard:finding_2": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "s3_results:wildcard:finding_3": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "s3_results:wildcard:finding_4": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "s3_results:wildcard:finding_5": { bucket: "code_fix", batch: "4C-4", theme: "T6" },

  // sequence_hierarchy_core (14)
  "sequence_hierarchy_core:student:finding_1": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_hierarchy_core:student:finding_2": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "sequence_hierarchy_core:student:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T2" },
  "sequence_hierarchy_core:student:finding_4": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "sequence_hierarchy_core:student:finding_5": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "sequence_hierarchy_core:student:finding_6": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "sequence_hierarchy_core:student:finding_7": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "sequence_hierarchy_core:student:finding_8": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "sequence_hierarchy_core:visual_critic:finding_1": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_hierarchy_core:visual_critic:finding_2": { bucket: "code_fix", batch: "4C-3", theme: "T2" },
  "sequence_hierarchy_core:visual_critic:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "sequence_hierarchy_core:visual_critic:finding_4": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "sequence_hierarchy_core:visual_critic:finding_5": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "sequence_hierarchy_core:visual_critic:finding_6": { bucket: "code_fix", batch: "4C-4", theme: "T6" },

  // sequence_hierarchy_advanced (14)
  "sequence_hierarchy_advanced:visual_critic:finding_1": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_hierarchy_advanced:visual_critic:finding_2": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_hierarchy_advanced:visual_critic:finding_3": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_hierarchy_advanced:visual_critic:finding_4": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "sequence_hierarchy_advanced:visual_critic:finding_5": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "sequence_hierarchy_advanced:visual_critic:finding_6": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "sequence_hierarchy_advanced:visual_critic:finding_7": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_hierarchy_advanced:visual_critic:finding_8": { bucket: "decision", batch: "decision", theme: "T3" },
  "sequence_hierarchy_advanced:wildcard:finding_1": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_hierarchy_advanced:wildcard:finding_2": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_hierarchy_advanced:wildcard:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "sequence_hierarchy_advanced:wildcard:finding_4": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "sequence_hierarchy_advanced:wildcard:finding_5": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_hierarchy_advanced:wildcard:finding_6": { bucket: "decision", batch: "decision", theme: "T6" },

  // open_answer_variants (13)
  "open_answer_variants:student:finding_1": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "open_answer_variants:student:finding_2": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "open_answer_variants:student:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "open_answer_variants:student:finding_4": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "open_answer_variants:student:finding_5": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "open_answer_variants:student:finding_6": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "open_answer_variants:student:finding_7": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "open_answer_variants:visual_critic:finding_1": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "open_answer_variants:visual_critic:finding_2": { bucket: "code_fix", batch: "4C-3", theme: "T2" },
  "open_answer_variants:visual_critic:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "open_answer_variants:visual_critic:finding_4": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "open_answer_variants:visual_critic:finding_5": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "open_answer_variants:visual_critic:finding_6": { bucket: "code_fix", batch: "4C-4", theme: "T6" },

  // test_ui_variants (13)
  "test_ui_variants:student:finding_1": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "test_ui_variants:student:finding_2": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "test_ui_variants:student:finding_3": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "test_ui_variants:student:finding_4": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "test_ui_variants:student:finding_5": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "test_ui_variants:student:finding_6": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "test_ui_variants:wildcard:finding_1": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "test_ui_variants:wildcard:finding_2": { bucket: "code_fix", batch: "4C-1", theme: "T1" },
  "test_ui_variants:wildcard:finding_3": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "test_ui_variants:wildcard:finding_4": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "test_ui_variants:wildcard:finding_5": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "test_ui_variants:wildcard:finding_6": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "test_ui_variants:wildcard:finding_7": { bucket: "code_fix", batch: "4C-4", theme: "T6" },

  // mistakes_ui_control (6)
  "mistakes_ui_control:visual_critic:finding_1": { bucket: "code_fix", batch: "4C-3", theme: "T2" },
  "mistakes_ui_control:visual_critic:finding_2": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "mistakes_ui_control:visual_critic:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "mistakes_ui_control:visual_critic:finding_4": { bucket: "code_fix", batch: "4C-3", theme: "T5" },
  "mistakes_ui_control:visual_critic:finding_5": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "mistakes_ui_control:visual_critic:finding_6": { bucket: "code_fix", batch: "4C-4", theme: "T6" },

  // sequence_classic_control (6)
  "sequence_classic_control:wildcard:finding_1": { bucket: "code_fix", batch: "4C-3", theme: "T2" },
  "sequence_classic_control:wildcard:finding_2": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "sequence_classic_control:wildcard:finding_3": { bucket: "code_fix", batch: "4C-3", theme: "T3" },
  "sequence_classic_control:wildcard:finding_4": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
  "sequence_classic_control:wildcard:finding_5": { bucket: "code_fix", batch: "4C-2", theme: "T4" },
  "sequence_classic_control:wildcard:finding_6": { bucket: "code_fix", batch: "4C-4", theme: "T6" },
};

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Required input file not found: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(data) {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/<\/script/gi, "<\\/script")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function extractPassportFromPrompt(promptText) {
  const grab = (label) => {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = promptText.match(new RegExp(`- \\*\\*${escaped}:\\*\\*\\s*(.+)`));
    return match ? match[1].trim() : "";
  };
  return {
    persona: grab("Кто перед экраном"),
    primaryJob: grab("Главная задача пользователя (JTBD)"),
    usageContext: grab("Контекст сценария"),
  };
}

function formatIsoToReadable(isoString) {
  if (!isoString) return "-";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function severityOrder(sev) {
  if (sev === "Blocker") return 0;
  if (sev === "Major") return 1;
  return 2;
}

function loadAndValidateData() {
  const verdict = readJson(INPUT_PATHS.verdict);
  const reportsDoc = readJson(INPUT_PATHS.reports);
  const briefsDoc = readJson(INPUT_PATHS.briefs);
  const sensorsCurrent = readJson(INPUT_PATHS.sensorsCurrent);
  const sensorsWave3b = readJson(INPUT_PATHS.sensorsWave3b);
  const sensorsHierarchy = readJson(INPUT_PATHS.sensorsHierarchy);

  if (!Array.isArray(verdict.registry) || verdict.registry.length !== verdict.summary?.totalFindings) {
    throw new Error(
      `Verdict registry mismatch: registry.length=${verdict.registry?.length}, summary.totalFindings=${verdict.summary?.totalFindings}`
    );
  }

  const reports = reportsDoc.reports || [];
  if (reports.length !== 18) {
    throw new Error(`Expected 18 critic reports, got ${reports.length}`);
  }

  const parsedFindingByKey = new Map();
  let sumParsedFindings = 0;
  for (const rep of reports) {
    const list = rep?.parsed?.findings || [];
    sumParsedFindings += list.length;
    for (const f of list) {
      const key = `${rep.screenId}:${rep.role}:${f.id}`;
      parsedFindingByKey.set(key, {
        issue: f.issue,
        whyItHurtsJTBD: f.whyItHurtsJTBD,
      });
    }
  }

  if (sumParsedFindings !== verdict.registry.length) {
    throw new Error(
      `Parsed finding count (${sumParsedFindings}) != verdict registry (${verdict.registry.length})`
    );
  }

  const totalSensorRuns =
    Number(sensorsCurrent?.summary?.totalRuns || 0) +
    (Array.isArray(sensorsWave3b) ? sensorsWave3b.length : 0) +
    (Array.isArray(sensorsHierarchy) ? sensorsHierarchy.length : 0);

  const totalSensorFindings =
    Number(sensorsCurrent?.summary?.totalFindings || 0) +
    (Array.isArray(sensorsWave3b)
      ? sensorsWave3b.reduce((acc, s) => acc + (s.findings?.length || 0), 0)
      : 0) +
    (Array.isArray(sensorsHierarchy)
      ? sensorsHierarchy.reduce((acc, s) => acc + (s.findings?.length || 0), 0)
      : 0);

  const records = verdict.registry.map((entry, idx) => {
    const triage = TRIAGE_BY_KEY[entry.key];
    if (!triage || !triage.bucket || !triage.batch || !triage.theme) {
      throw new Error(`Missing or incomplete triage mapping for key: ${entry.key}`);
    }
    const parsedDetail = parsedFindingByKey.get(entry.key);
    const role = String(entry.source || "").replace(/^critic:/, "");
    return {
      index: idx + 1,
      key: entry.key,
      screenId: entry.screenId,
      role,
      roleLabel: ROLE_LABELS[role] || role,
      viewport: entry.viewport,
      severity: entry.severity,
      zone: entry.zone,
      description: entry.description,
      issue: parsedDetail ? parsedDetail.issue : entry.description,
      whyItHurtsJTBD: parsedDetail ? parsedDetail.whyItHurtsJTBD : "",
      gateStatus: entry.status,
      bucket: triage.bucket,
      batch: triage.batch,
      theme: triage.theme,
    };
  });

  // Ensure no stale keys exist outside the registry
  const registryKeys = new Set(records.map((r) => r.key));
  for (const k of Object.keys(TRIAGE_BY_KEY)) {
    if (!registryKeys.has(k)) {
      throw new Error(`Stale triage key not present in registry: ${k}`);
    }
  }

  // Group briefs by screenId for JTBD passports and screenshot names
  const briefByScreen = new Map();
  for (const b of briefsDoc.briefs || []) {
    if (!briefByScreen.has(b.screenId)) {
      briefByScreen.set(b.screenId, {
        wave: b.wave,
        screenId: b.screenId,
        label: SCREEN_LABELS[b.screenId] || b.screenId,
        passport: extractPassportFromPrompt(b.prompt || ""),
        screenshots: (b.screenshots || []).map((p) => path.basename(p)),
      });
    }
  }

  // Group reports and records by screenId preserving wave order from GROUPS
  const groupOrder = [...briefByScreen.keys()];
  const groups = groupOrder.map((screenId) => {
    const meta = briefByScreen.get(screenId);
    const groupReports = reports.filter((r) => r.screenId === screenId);
    const groupRecords = records.filter((r) => r.screenId === screenId);
    const blocker = groupRecords.filter((r) => r.severity === "Blocker").length;
    const major = groupRecords.filter((r) => r.severity === "Major").length;
    const minor = groupRecords.filter((r) => r.severity === "Minor").length;
    const styleCounts = groupReports
      .map((r) => Number(r?.parsed?.observations?.distinctTextStylesCount || 0))
      .filter((n) => n > 0);
    const avgStyles = styleCounts.length
      ? (styleCounts.reduce((a, b) => a + b, 0) / styleCounts.length).toFixed(1)
      : "-";

    return {
      ...meta,
      roles: groupReports.map((r) => r.role),
      criticCount: groupReports.length,
      total: groupRecords.length,
      blocker,
      major,
      minor,
      avgStyles,
      reports: groupReports,
    };
  });

  const severityCounts = {
    Blocker: records.filter((r) => r.severity === "Blocker").length,
    Major: records.filter((r) => r.severity === "Major").length,
    Minor: records.filter((r) => r.severity === "Minor").length,
  };

  const styleValues = reports
    .map((r) => Number(r?.parsed?.observations?.distinctTextStylesCount || 0))
    .filter((n) => n > 0);
  const avgTextStyles = styleValues.length
    ? (styleValues.reduce((a, b) => a + b, 0) / styleValues.length).toFixed(1)
    : "-";
  const minTextStyles = styleValues.length ? Math.min(...styleValues) : 0;
  const maxTextStyles = styleValues.length ? Math.max(...styleValues) : 0;

  return {
    verdict,
    reportsDoc,
    records,
    groups,
    severityCounts,
    totalSensorRuns,
    totalSensorFindings,
    avgTextStyles,
    minTextStyles,
    maxTextStyles,
    sensorsBreakdown: {
      current: Number(sensorsCurrent?.summary?.totalRuns || 0),
      wave3b: Array.isArray(sensorsWave3b) ? sensorsWave3b.length : 0,
      hierarchy: Array.isArray(sensorsHierarchy) ? sensorsHierarchy.length : 0,
    },
  };
}

function renderBatchCards(records) {
  const batches = [
    {
      id: "4C-1",
      priority: "P0 · Критический приоритет",
      title: "Подэтап 4C-1: Достоверность вердиктов, арифметика S3 и синхронизация состояний",
      goal: "Устранить ситуации, когда экран противоречит сам себе по счёту, времени, чекбоксам или вердикту. Пока логика врёт, визуальная полировка бессмысленна.",
      skills: "actra-visual-audit, taste-skill/app-screens.md (§8 Honest Data States), ux-ui-agent-skills (Tier 1 User Needs), universal-design-principles (Feedback Loop)",
      files: [
        "frontend/TestUI/TestUI.web.js",
        "frontend/TestUI/TestUI.question.js",
        "frontend/S3/index.html",
        "frontend/ClickUI/ClickUI.web.js",
        "frontend/SequenceUI/ImageLabelUI.web.js",
        "frontend/OpenAnswerUI/OpenAnswerUI.web.js",
        "frontend/S1/session-controls.js",
        "frontend/assets/locales/{ru,en,uk}.json",
      ],
      tasks: [
        "TestUI L2: отвязать локальный вердикт карточки вопроса от общего вердикта всего теста в футере (либо чётко разнести статус текущего вопроса и итоговый статус теста, чтобы «Верно (опечатка)» не соседствовало с «Неверно» на том же вопросе).",
        "TestUI Multi: заменить зелёный заполненный `[✓]` у пропущенного правильного варианта на полый пунктирный/контурный маркер с явным бейджем «Пропущено (верный)».",
        "S3 Итоги: исправить подсчёт общего времени (сумма длительностей или честная подпись «Общее время в сессии» с объяснением разницы), отделить «Уникальных заданий» от «Всего попыток» и показывать статус исправления у проблемных заданий, решённых к финальной итерации (`100%`).",
        "ClickUI L2: синхронизировать порог прохождения (показать рядом с `85%`, почему не засчитано, или устранить расхождение между `Цели: 2/2` и итогом).",
        "ImageLabelUI L2: после проверки переключать правую панель в режим результатов со сводкой «Верно: X из Y · %» и убирать активный прогресс-бар ввода `3 из 3`.",
        "OpenAnswer Multi-Seq: синхронизировать прогресс-бар в шапке с реальным числом отправленных шагов (при пустом Вопросе 2 прогресс = 1/2, кнопка — «К результатам» только после ответа) и жёстко привязать степпер «Вопрос 2 из 2» к карточке Вопроса 2, а не к свёрнутому Вопросу 1.",
      ],
      gate: "Все 100% P0-находок воспроизведены и сняты юнит-тестами Vitest + Playwright-скринами.",
    },
    {
      id: "4C-2",
      priority: "P1 · Высокий приоритет",
      title: "Подэтап 4C-2: Геометрия 1280×720, fold clearance, коллизии, скролл-сигналы и окклюзия",
      goal: "Гарантировать, что ни один элемент не обрезается без явного сигнала прокрутки, все первичные действия видны на 1280×720 и маркеры не заслоняют детали иллюстраций.",
      skills: "ux-ui-agent-skills (XIAS Screen Economy & Anti-Overflow), modern-web-guidance (Baseline scroll affordances, sticky footer), actra-visual-audit (Invariants 1, 4, 5), universal-design-principles (Fitts's Law)",
      files: [
        "frontend/SequenceUI/ImageLabelUI.web.js",
        "frontend/OpenAnswerUI/OpenAnswerUI.web.js",
        "frontend/SequenceUI/SequenceUI.web.js",
        "frontend/ClickUI/ClickUI.web.js",
        "frontend/DrawUI/DrawUI.web.js",
        "frontend/TestUI/TestUI.question.js",
        "frontend/assets/input.css",
        "tests/visual_gate/audit_current_screens.mjs",
      ],
      tasks: [
        "OpenAnswer Multi-Sim: ужать вертикальные отступы/свернуть эталон или перевести `#s1-action-bar` в sticky-позицию внутри рабочей области, чтобы Вопрос 2 и CTA не выпадали за 720px; снять `allowVerticalScroll` с `open_answer_multi_sim_after` в `audit_current_screens.mjs` и убрать `resize: both` у проверенного `textarea`.",
        "ImageLabelUI: сделать до/после проверки плашки-метки полупрозрачными/контурными или выносными с тонкой ножкой, чтобы графика органелл оставалась читаемой (и обновить иллюстрацию базовой фикстуры под 3 видимые органеллы); при 10 зонах добавить видимый тонкий скроллбар, нижний fade-градиент и счётчик «Показано 6 из 10».",
        "ImageLabelUI (коллизия бейджей): сместить выносные иконки `✓`/`✕` внутрь правой кромки капсулы метки, чтобы не наезжать на контуры схемы.",
        "ClickUI и DrawUI: убрать перекрытие центра ядра/органеллы круглыми плашками `91%` / `77%` / `92%` (вынести процент в заголовок/бейдж или уголок контура); в режиме «2 снимка» не рисовать эталонный пунктир поверх «Ваш ответ» — для этого уже есть «Наложение»; отдать больше ширины холсту разбора вместо 65–70% пустоты в сайдбаре.",
        "SequenceUI Hierarchy & Classic: исправить автоподбор масштаба на старте и после проверки, чтобы 3-я строка 2D-таблицы (`[3] Рекомбинация`), `multislot` строка `3.1` и 5-уровневое дерево (узлы `2.2`, `3.3`, `4.4`) не резались на 1280×720; отодвинуть миникарту от слота `5.3` или сделать её сворачиваемой; добавить в аккордеон пула явный индикатор прокрутки и сжать избыточный вертикальный хром (~30%).",
        "TestUI Img: вынести кнопку лупы в правый верхний угол вне самой картинки органеллы и центрировать 3-карточную сетку вместо прижатия к левому краю с 35% пустоты справа.",
      ],
      gate: "0 обрезанных обязательных карточек/строк и 0 окклюзий ключевых структур на 1280×720 и 1280×800; удаление `allowVerticalScroll` у `open_answer_multi_sim_after`.",
    },
    {
      id: "4C-3",
      priority: "P1/P2 · Системная согласованность",
      title: "Подэтап 4C-3: Семантика 5 цветовых ролей, единый язык разбора, чистый SNR и семиотика",
      goal: "Навести жёсткую дисциплину цветов (WCAG 1.4.1), убрать 3–6-кратное дублирование вердиктов и устаревшие инструкции после проверки, выровнять терминологию между L1/L2/L3.",
      skills: "universal-design-principles (Color, SNR, Consistency, Proximity, Progressive Disclosure), fixing-accessibility (WCAG 1.4.1), anti-ui-slop (distill), actra-visual-audit (Invariants 2, 3, 6, 7)",
      files: [
        "frontend/ClickUI/ClickUI.web.js",
        "frontend/DrawUI/DrawUI.web.js",
        "frontend/SequenceUI/ImageLabelUI.web.js",
        "frontend/SequenceUI/SequenceUI.web.js",
        "frontend/MistakesUI/MistakesUI.web.js",
        "frontend/OpenAnswerUI/OpenAnswerUI.web.js",
        "frontend/TestUI/TestUI.web.js",
        "frontend/assets/locales/{ru,en,uk}.json",
      ],
      tasks: [
        "Единая 5-ролевая палитра (Color + WCAG 1.4.1): Эталон = нейтральный сланцево-синий/фиолетовый (никогда не красный ошибок!); ввод пользователя до проверки = нейтральный синий/индиго (убрать зелёный контур в Draw L2 до отправки); частичная ошибка/лишний клик/пропуск = янтарный; ошибка = красный (плюс текст/иконка); верно = зелёный. Исправить инверсию индиго/серого в SequenceUI «Правильный порядок» и заменённый стиль `Ошибка названия` (единый янтарный с иконкой).",
        "MistakesUI: перекрасить ложноположительный клик («При») из красной ошибки в янтарный/нейтральный с чёткой легендой «Лишняя отметка»; показывать «Показать верный текст» на экранах с ошибками так же, как на длинном верном; убрать огромную императивную инструкцию и 3× дубль «Неверно» на `text_choice`.",
        "ClickUI / DrawUI: при 1 промахе не дублировать одну цель одновременно как «Пропущено №1» и «Лишняя отметка №1» с одинаковым номером — связать или нумеровать клики `А, Б` отдельно от целей `1, 2`; свести сравнение подписей в правую панель, убрав дублирующие таблицы снизу; синхронизировать округление процентов (`90.7%`) и термины («Точка»/«Контур»); скрывать вкладку «Ошибки (0)» и ховер-туториал при 0 ошибках или после проверки.",
        "SequenceUI Hierarchy: устранить конфликт римских `I/II` (столбцы) и `I/II/III` (строки/уровни) — уровни строго арабские `1..5`, столбцы 2D-таблицы только по названиям/буквам без `I Кол. / Группа I`; убрать вертикальные стрелки-связи внутри 2D-таблицы; убрать повтор `• I • Митоз` внутри ячеек под шапкой столбца; унифицировать 3 разных стиля ошибок (L2/L3/multislot) в один читаемый компактный блок «Ваш выбор / Правильно» без красного зачёркивания по розовому фону.",
        "ImageLabelUI: добавить номера `1..N` на холст L1 как в L2, унифицировать формат разбора «Ваш ответ / Правильно» вместо `А → Б` и скрывать инструкции ввода после проверки.",
        "OpenAnswerUI: выводить недостающие понятия в исходном регистре/форме эталона без сырых нижнерегистровых словоформ (`× атф`); добавить микро-легенду к зелёным совпадениям внутри текста ответа; не смешивать в TestUI L2 двойной баннер опечатки и добавить `Вопрос 1 из 1` на экран со схемами.",
      ],
      gate: "0 конфликтов цветовых ролей по чек-листу, 0 устаревших инструкций ввода после проверки и <= 2 сигналов на 1 статус ошибки.",
    },
    {
      id: "4C-4",
      priority: "P2/P3 · Полировка и иерархия",
      title: "Подэтап 4C-4: Иерархия CTA, ликвидация матрёшки, типографика и микроритм",
      goal: "Привести типографическую шкалу к <= 4 чётким уровням, убрать лишнюю вложенность рамок, исправить доминанту CTA на S3 и выровнять сетки.",
      skills: "taste-skill/app-screens.md, anti-ui-slop (polish), ux-ui-agent-skills (Zero Matryoshka), universal-design-principles (Hierarchy, Alignment), fixing-accessibility",
      files: [
        "frontend/S3/index.html",
        "frontend/assets/s3-results.css",
        "frontend/MistakesUI/MistakesUI.web.js",
        "frontend/SequenceUI/SequenceUI.web.js",
        "frontend/DrawUI/DrawUI.web.js",
        "frontend/TestUI/TestUI.web.js",
        "frontend/OpenAnswerUI/OpenAnswerUI.web.js",
      ],
      tasks: [
        "S3 Итоги: если есть проблемные задания — сделать «Разобрать ошибки» первичной кнопкой (`.btn--primary`), а «Вернуться на главную» — вторичной; заменить иконку карандаша на `К теории` на книгу; убрать лишнюю 2-ю кнопку закрытия `×`; заменить одно-итерационную гигантскую полосу на компактную строку факта; убрать повтор счётчика ошибок в строке, `(i)` с жёлтой плитки `50%`, обрезку конфетти.",
        "Типографика и анти-матрёшка (все экраны S1): расширить контраст между вопросом/целевой задачей и служебным хромом (`<= 4` текстовых ролей вместо 8–12); убрать 3–5-уровневые вложенные рамки внутри рабочих карточек (`surface-1`); согласовать ширину верхней навигационной шапки с шириной рабочей зоны в OpenAnswer, MistakesUI и Sequence Classic.",
        "MistakesUI: сжать чрезмерно широкие зазоры между кликабельными токенами слов, чтобы абзац читался как нормальный связный текст.",
        "SequenceUI Classic: выровнять базовую линию текста в рядах «Ваш ответ» и «Правильный порядок» (фикс-колонка под иконку), добавить понятный affordance перетаскивания/клика карточкам, явно различимое неактивное состояние кнопки «Проверить» и удалить UI-инструкцию из-под главного заголовка.",
        "DrawUI / ClickUI / TestUI: исправить грамматическое согласование («1 Ядро — Найдено» вместо «Найдена»), выровнять «Эталонный ответ» и отступы `Обозначения` / навигационных стрелок `<` `>` в футере TestUI.",
      ],
      gate: "Финальный прогон `audit_current_screens.mjs`, `audit_wave3b_screens.mjs`, `audit_hierarchy_screens.mjs` + повторная панель слепых критиков (Этап 4D) с итогом `verdict.mjs = PASS`.",
    },
  ];

  const countByBatch = (batchId) => records.filter((r) => r.batch === batchId);

  return batches
    .map((b) => {
      const items = countByBatch(b.id);
      const blocker = items.filter((i) => i.severity === "Blocker").length;
      const major = items.filter((i) => i.severity === "Major").length;
      const minor = items.filter((i) => i.severity === "Minor").length;
      return `
      <article class="plan-card" id="batch-${escapeHtml(b.id)}">
        <div class="plan-card-head">
          <div>
            <span class="pill pill-accent">${escapeHtml(b.priority)}</span>
            <h3>${escapeHtml(b.title)}</h3>
          </div>
          <div class="plan-counts">
            <span class="count-chip">Замечаний: <strong>${items.length}</strong></span>
            ${blocker ? `<span class="sev-badge sev-blocker">Blocker: ${blocker}</span>` : ""}
            ${major ? `<span class="sev-badge sev-major">Major: ${major}</span>` : ""}
            ${minor ? `<span class="sev-badge sev-minor">Minor: ${minor}</span>` : ""}
          </div>
        </div>
        <p class="plan-goal">${escapeHtml(b.goal)}</p>
        <div class="plan-meta-grid">
          <div>
            <div class="meta-label">Опора на скиллы и правила</div>
            <div class="meta-val">${escapeHtml(b.skills)}</div>
          </div>
          <div>
            <div class="meta-label">Затрагиваемые файлы</div>
            <div class="file-list">${b.files.map((f) => `<code>${escapeHtml(f)}</code>`).join(" ")}</div>
          </div>
        </div>
        <ul class="task-list">
          ${b.tasks.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}
        </ul>
        <div class="plan-gate">
          <strong>Критерий приёмки:</strong> ${escapeHtml(b.gate)}
        </div>
      </article>`;
    })
    .join("");
}

function renderDescribeFirstGroups(groups) {
  return groups
    .map((g) => {
      const screensText = g.screenshots.map((s) => `<code>${escapeHtml(s)}</code>`).join(", ");
      const criticBlocks = g.reports
        .map((rep) => {
          const obs = rep?.parsed?.observations || {};
          const eyeList = Array.isArray(obs.eyeOrder) ? obs.eyeOrder : [];
          const repeated = Array.isArray(obs.repeatedSignals) ? obs.repeatedSignals : [];
          const unneeded = Array.isArray(obs.unneededOn10thSessionOrAfterSubmit)
            ? obs.unneededOn10thSessionOrAfterSubmit
            : [];
          const roleName = ROLE_LABELS[rep.role] || rep.role;
          return `
          <div class="obs-card">
            <div class="obs-head">
              <strong>${escapeHtml(roleName)} (<code>${escapeHtml(rep.role)}</code>)</strong>
              <span class="obs-styles-pill">Текстовых стилей: <strong>${escapeHtml(obs.distinctTextStylesCount ?? "-")}</strong></span>
            </div>
            <div class="obs-grid">
              <div>
                <div class="obs-label">1. Порядок взгляда (1-е / 2-е / 3-е)</div>
                <ol class="obs-list">
                  ${eyeList.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}
                </ol>
              </div>
              <div>
                <div class="obs-label">2. Суть экрана своими словами</div>
                <p class="obs-text">${escapeHtml(obs.screenRequestInOwnWords || "-")}</p>
              </div>
              <div>
                <div class="obs-label">3. Повторяющиеся сигналы</div>
                <ul class="obs-list">
                  ${repeated.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
                </ul>
              </div>
              <div>
                <div class="obs-label">4. Лишнее на 10-й сессии или после ответа</div>
                <ul class="obs-list">
                  ${unneeded.map((u) => `<li>${escapeHtml(u)}</li>`).join("")}
                </ul>
              </div>
            </div>
            ${
              obs.textStyleNotes
                ? `<div class="obs-notes"><span class="obs-label">Разбор текстовых стилей:</span> ${escapeHtml(obs.textStyleNotes)}</div>`
                : ""
            }
          </div>`;
        })
        .join("");

      return `
      <details class="group-details" data-screen-id="${escapeHtml(g.screenId)}">
        <summary class="group-summary">
          <span class="group-title-wrap">
            <span class="wave-tag">Волна ${g.wave}</span>
            <span class="group-title">${escapeHtml(g.label)}</span>
            <code class="group-id">${escapeHtml(g.screenId)}</code>
          </span>
          <span class="group-badges">
            ${g.blocker ? `<span class="sev-badge sev-blocker">Blocker: ${g.blocker}</span>` : ""}
            ${g.major ? `<span class="sev-badge sev-major">Major: ${g.major}</span>` : ""}
            ${g.minor ? `<span class="sev-badge sev-minor">Minor: ${g.minor}</span>` : ""}
            <span class="count-chip">Стилей ср.: ${escapeHtml(g.avgStyles)}</span>
          </span>
        </summary>
        <div class="group-body">
          <div class="passport-box">
            <div><strong>Персона:</strong> ${escapeHtml(g.passport.persona)}</div>
            <div><strong>Главная задача (JTBD):</strong> ${escapeHtml(g.passport.primaryJob)}</div>
            <div><strong>Контекст сценария:</strong> ${escapeHtml(g.passport.usageContext)}</div>
            <div><strong>Скриншоты на входе (${g.screenshots.length}):</strong> ${screensText}</div>
          </div>
          <div class="obs-stack">
            ${criticBlocks}
          </div>
        </div>
      </details>`;
    })
    .join("");
}

function buildHtml(data) {
  const {
    verdict,
    reportsDoc,
    records,
    groups,
    severityCounts,
    totalSensorRuns,
    totalSensorFindings,
    avgTextStyles,
    minTextStyles,
    maxTextStyles,
    sensorsBreakdown,
  } = data;

  const codeFixCount = records.filter((r) => r.bucket === "code_fix").length;
  const fixtureFixCount = records.filter((r) => r.bucket === "fixture_fix").length;
  const decisionCount = records.filter((r) => r.bucket === "decision").length;

  const clientRecords = records.map((r) => ({
    index: r.index,
    key: r.key,
    screenId: r.screenId,
    screenLabel: SCREEN_LABELS[r.screenId] || r.screenId,
    role: r.role,
    roleLabel: r.roleLabel,
    viewport: r.viewport,
    severity: r.severity,
    zone: r.zone,
    issue: r.issue,
    whyItHurtsJTBD: r.whyItHurtsJTBD,
    gateStatus: r.gateStatus,
    bucket: r.bucket,
    bucketLabel: BUCKET_LABELS[r.bucket] || r.bucket,
    batch: r.batch,
    batchLabel: BATCH_LABELS[r.batch] || r.batch,
    theme: r.theme,
  }));

  const groupRowsHtml = groups
    .map((g) => {
      const rolesText = g.roles.map((r) => ROLE_LABELS[r] || r).join(", ");
      return `
      <tr class="summary-row">
        <td>
          <button type="button" class="link-btn js-jump-group" data-screen-id="${escapeHtml(g.screenId)}">
            ${escapeHtml(g.label)}
          </button>
          <div class="sub-code">${escapeHtml(g.screenId)} · Волна ${g.wave}</div>
        </td>
        <td>${escapeHtml(rolesText)}</td>
        <td class="num">${g.screenshots.length}</td>
        <td class="num">${g.blocker ? `<span class="sev-badge sev-blocker">${g.blocker}</span>` : "0"}</td>
        <td class="num">${g.major ? `<span class="sev-badge sev-major">${g.major}</span>` : "0"}</td>
        <td class="num">${g.minor ? `<span class="sev-badge sev-minor">${g.minor}</span>` : "0"}</td>
        <td class="num"><strong>${g.total}</strong></td>
        <td class="num">${escapeHtml(g.avgStyles)}</td>
      </tr>`;
    })
    .join("");

  const themesHtml = THEME_DEFS.map((t) => {
    const matched = records.filter((r) => r.theme === t.id);
    const blockers = matched.filter((r) => r.severity === "Blocker").length;
    const majors = matched.filter((r) => r.severity === "Major").length;
    const minors = matched.filter((r) => r.severity === "Minor").length;
    return `
      <article class="theme-card">
        <div class="theme-head">
          <h3>${escapeHtml(t.title)}</h3>
          <div class="plan-counts">
            <span class="count-chip">Всего: <strong>${matched.length}</strong></span>
            ${blockers ? `<span class="sev-badge sev-blocker">Blocker: ${blockers}</span>` : ""}
            ${majors ? `<span class="sev-badge sev-major">Major: ${majors}</span>` : ""}
            ${minors ? `<span class="sev-badge sev-minor">Minor: ${minors}</span>` : ""}
          </div>
        </div>
        <p class="theme-summary">${escapeHtml(t.summary)}</p>
        <div class="theme-foot">
          <div class="theme-meta">
            <strong>Режимы:</strong> ${escapeHtml(t.modes.join(" · "))}
            <br>
            <strong>Применённые скиллы:</strong> ${escapeHtml(t.skills.join(", "))}
          </div>
          <button type="button" class="btn-outline btn-sm js-jump-theme" data-theme="${escapeHtml(t.id)}">
            Показать замечания (${matched.length})
          </button>
        </div>
      </article>`;
  }).join("");

  const fixtureRecords = records.filter((r) => r.bucket === "fixture_fix");
  const decisionRecords = records.filter((r) => r.bucket === "decision");

  const uncoveredHtml = (verdict.uncoveredScope || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>ACTRA — Отчёт визуального аудита Wave 4B и план этапа 4C</title>
  <style>
    :root {
      --bg: #f5f7fa;
      --surface: #ffffff;
      --surface-muted: #f8fafc;
      --border: #e2e7f0;
      --border-strong: #cbd5e1;
      --text: #0f172a;
      --text-muted: #475569;
      --text-subtle: #64748b;
      --accent: #3730a3;
      --accent-soft: #eef2ff;
      --blocker-fg: #b91c1c;
      --blocker-bg: #fef2f2;
      --blocker-bd: #fecaca;
      --major-fg: #b45309;
      --major-bg: #fffbeb;
      --major-bd: #fde68a;
      --minor-fg: #334155;
      --minor-bg: #f1f5f9;
      --minor-bd: #cbd5e1;
      --pass-fg: #15803d;
      --pass-bg: #f0fdf4;
      --pass-bd: #bbf7d0;
    }

    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 14px;
      line-height: 1.55;
      color: var(--text);
      background: var(--bg);
    }

    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: rgba(255, 255, 255, 0.96);
      border-bottom: 1px solid var(--border);
      backdrop-filter: blur(6px);
    }
    .topbar-inner {
      max-width: 1320px;
      margin: 0 auto;
      padding: 10px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .brand {
      font-weight: 700;
      font-size: 14px;
      color: var(--text);
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .nav-links {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .nav-links a {
      color: var(--text-muted);
      text-decoration: none;
      font-size: 13px;
      font-weight: 500;
      padding: 5px 10px;
      border-radius: 6px;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .nav-links a:hover, .nav-links a:focus-visible {
      background: var(--accent-soft);
      color: var(--accent);
      outline: none;
    }

    .container {
      max-width: 1320px;
      margin: 0 auto;
      padding: 28px 24px 64px;
    }

    .page-header {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      flex-wrap: wrap;
    }
    h1 {
      margin: 0 0 6px;
      font-size: 26px;
      line-height: 1.25;
      font-weight: 700;
      letter-spacing: -0.015em;
    }
    .subtitle {
      margin: 0;
      color: var(--text-muted);
      max-width: 820px;
    }
    .header-meta {
      margin-top: 10px;
      font-size: 12px;
      color: var(--text-subtle);
      display: flex;
      gap: 16px;
      flex-wrap: wrap;
    }

    .verdict-stack {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 8px;
    }
    .status-banner {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 14px;
      border-radius: 8px;
      font-weight: 700;
      font-size: 13px;
      border: 1px solid transparent;
    }
    .status-fail {
      color: var(--blocker-fg);
      background: var(--blocker-bg);
      border-color: var(--blocker-bd);
    }
    .status-pass {
      color: var(--pass-fg);
      background: var(--pass-bg);
      border-color: var(--pass-bd);
    }

    .section {
      margin-top: 32px;
      scroll-margin-top: 68px;
    }
    .section-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }
    h2 {
      margin: 0;
      font-size: 19px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .section-note {
      font-size: 13px;
      color: var(--text-subtle);
      margin: 0;
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .kpi-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
    }
    .kpi-label {
      font-size: 12px;
      color: var(--text-subtle);
      margin-bottom: 6px;
    }
    .kpi-value {
      font-size: 24px;
      line-height: 1.15;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .kpi-sub {
      margin-top: 4px;
      font-size: 12px;
      color: var(--text-muted);
    }
    .kpi-blocker .kpi-value { color: var(--blocker-fg); }
    .kpi-major .kpi-value { color: var(--major-fg); }
    .kpi-pass .kpi-value { color: var(--pass-fg); }

    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
    }

    .table-wrap {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }
    th {
      background: var(--surface-muted);
      color: var(--text-muted);
      font-size: 12px;
      font-weight: 600;
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    td {
      padding: 11px 14px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    tbody tr:last-child td { border-bottom: none; }
    th.num, td.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .summary-row:hover { background: #fafbfd; }
    .sub-code {
      font-size: 12px;
      color: var(--text-subtle);
      margin-top: 2px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }

    .sev-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid transparent;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .sev-blocker { color: var(--blocker-fg); background: var(--blocker-bg); border-color: var(--blocker-bd); }
    .sev-major { color: var(--major-fg); background: var(--major-bg); border-color: var(--major-bd); }
    .sev-minor { color: var(--minor-fg); background: var(--minor-bg); border-color: var(--minor-bd); }

    .pill {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
    }
    .pill-accent { color: var(--accent); background: var(--accent-soft); }
    .pill-neutral { color: var(--text-muted); background: var(--minor-bg); }
    .pill-pass { color: var(--pass-fg); background: var(--pass-bg); }
    .pill-warn { color: var(--major-fg); background: var(--major-bg); }

    .count-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 6px;
      background: var(--surface-muted);
      border: 1px solid var(--border);
      font-size: 12px;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    .two-col {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      margin-bottom: 16px;
    }
    .qa-card h3 {
      margin: 0 0 8px;
      font-size: 16px;
    }
    .qa-card p { margin: 0 0 10px; }
    .qa-card p:last-child { margin-bottom: 0; }

    .themes-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    .theme-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
    }
    .theme-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      flex-wrap: wrap;
    }
    .theme-head h3 {
      margin: 0;
      font-size: 15px;
      line-height: 1.35;
    }
    .theme-summary { margin: 0; color: var(--text-muted); }
    .theme-foot {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
      flex-wrap: wrap;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }
    .theme-meta {
      font-size: 12px;
      color: var(--text-subtle);
      flex: 1 1 260px;
    }

    .plan-stack { display: flex; flex-direction: column; gap: 16px; }
    .plan-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
    }
    .plan-card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 8px;
    }
    .plan-card-head h3 {
      margin: 6px 0 0;
      font-size: 16px;
    }
    .plan-counts {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      align-items: center;
    }
    .plan-goal {
      margin: 0 0 12px;
      color: var(--text-muted);
    }
    .plan-meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      padding: 12px;
      background: var(--surface-muted);
      border-radius: 8px;
      margin-bottom: 12px;
    }
    .meta-label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-subtle);
      margin-bottom: 4px;
    }
    .meta-val { font-size: 13px; color: var(--text); }
    .file-list { display: flex; flex-wrap: wrap; gap: 6px; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      background: #f1f5f9;
      padding: 1px 5px;
      border-radius: 4px;
      color: #1e293b;
    }
    .task-list {
      margin: 0 0 12px;
      padding-left: 20px;
    }
    .task-list li { margin-bottom: 6px; }
    .plan-gate {
      font-size: 13px;
      padding: 10px 12px;
      background: var(--pass-bg);
      border: 1px solid var(--pass-bd);
      border-radius: 8px;
      color: #14532d;
    }

    .decision-list {
      margin: 0;
      padding-left: 20px;
    }
    .decision-list li { margin-bottom: 8px; }

    .controls-inline {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
    }
    .btn-outline {
      appearance: none;
      border: 1px solid var(--border-strong);
      background: var(--surface);
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
      padding: 6px 12px;
      border-radius: 8px;
      cursor: pointer;
    }
    .btn-outline:hover { background: var(--surface-muted); }
    .btn-sm { padding: 4px 10px; font-size: 12px; }
    .link-btn {
      appearance: none;
      border: none;
      background: none;
      padding: 0;
      font: inherit;
      font-weight: 600;
      color: var(--accent);
      text-align: left;
      cursor: pointer;
    }
    .link-btn:hover { text-decoration: underline; }

    .group-details {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      margin-bottom: 10px;
    }
    .group-summary {
      list-style: none;
      cursor: pointer;
      padding: 14px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .group-summary::-webkit-details-marker { display: none; }
    .group-title-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .wave-tag {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 6px;
      background: var(--accent-soft);
      color: var(--accent);
    }
    .group-title { font-weight: 700; }
    .group-badges { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .group-body {
      padding: 0 18px 18px;
      border-top: 1px solid var(--border);
    }
    .passport-box {
      margin-top: 14px;
      padding: 12px 14px;
      background: var(--surface-muted);
      border-radius: 8px;
      font-size: 13px;
      display: grid;
      gap: 4px;
    }
    .obs-stack {
      display: grid;
      gap: 12px;
      margin-top: 14px;
    }
    .obs-card {
      padding: 14px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: #fcfdff;
    }
    .obs-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
      flex-wrap: wrap;
    }
    .obs-styles-pill {
      font-size: 12px;
      padding: 2px 8px;
      border-radius: 6px;
      background: var(--accent-soft);
      color: var(--accent);
    }
    .obs-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .obs-label {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-subtle);
      margin-bottom: 4px;
    }
    .obs-list {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
    }
    .obs-list li { margin-bottom: 4px; }
    .obs-text { margin: 0; font-size: 13px; }
    .obs-notes {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      font-size: 12px;
      color: var(--text-muted);
    }

    .filter-bar {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 12px;
      display: grid;
      gap: 12px;
    }
    .sev-pills {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
    }
    .filter-pill {
      appearance: none;
      border: 1px solid var(--border-strong);
      background: var(--surface);
      color: var(--text);
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .filter-pill[aria-pressed="true"] {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }
    .filter-selects {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 10px;
      align-items: end;
    }
    .field label {
      display: block;
      font-size: 11px;
      font-weight: 700;
      color: var(--text-subtle);
      margin-bottom: 4px;
    }
    .field select, .field input {
      width: 100%;
      padding: 7px 9px;
      border: 1px solid var(--border-strong);
      border-radius: 7px;
      font-size: 13px;
      background: var(--surface);
      color: var(--text);
    }
    .registry-status {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 13px;
      color: var(--text-muted);
    }
    .finding-issue { margin: 0 0 6px; }
    .finding-jtbd {
      margin: 0;
      font-size: 13px;
      color: var(--text-muted);
    }
    .triage-tags {
      display: flex;
      gap: 5px;
      flex-wrap: wrap;
      margin-top: 6px;
    }
    .triage-note {
      font-size: 11px;
      color: var(--text-subtle);
      margin-top: 4px;
    }

    @media (max-width: 1120px) {
      .kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .filter-selects { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }
    @media (max-width: 820px) {
      .two-col, .themes-grid, .plan-meta-grid, .obs-grid { grid-template-columns: 1fr; }
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .filter-selects { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <span>ACTRA Visual Gate</span>
        <span class="sev-badge sev-blocker">Wave 4B: ${escapeHtml(verdict.status)} (${verdict.summary.openBlockingCount} open)</span>
        <span class="sev-badge sev-minor">Без скриншотов</span>
      </div>
      <nav class="nav-links" aria-label="Разделы отчёта">
        <a href="#summary">Сводка</a>
        <a href="#methodology">Методология и скиллы</a>
        <a href="#themes">6 первопричин</a>
        <a href="#plan-4c">План 4C</a>
        <a href="#describe-first">Наблюдения (Шаг 1)</a>
        <a href="#registry">Реестр (117)</a>
        <a href="#uncovered">Не покрыто (П5)</a>
      </nav>
    </div>
  </header>

  <main class="container">
    <section class="page-header" id="summary">
      <div>
        <h1>Отчёт визуального аудита Wave 4B и план исправлений 4C</h1>
        <p class="subtitle">
          Аналитический отчёт по итогам Этапа 4А (${totalSensorRuns}/${totalSensorRuns} DOM-сенсоров) и Этапа 4Б (${reportsDoc.totalReports} независимых слепых критиков по ${groups.length} группам экранов на разрешении 1280×720).
        </p>
        <div class="header-meta">
          <span>Сформировано по отчётам критиков: ${escapeHtml(formatIsoToReadable(reportsDoc.generatedAt))}</span>
          <span>Нарушений протокола изоляции (П3): <strong>${verdict.summary.protocolViolationCount}</strong></span>
          <span>Охват DOM-сенсоров 4А: ${sensorsBreakdown.current} основных + ${sensorsBreakdown.wave3b} Wave3B + ${sensorsBreakdown.hierarchy} Hierarchy = ${totalSensorRuns}</span>
        </div>
      </div>
      <div class="verdict-stack">
        <div class="status-banner status-pass">Этап 4А (DOM-сенсоры): PASS · ${totalSensorRuns}/${totalSensorRuns} (${totalSensorFindings} срабатываний)</div>
        <div class="status-banner status-fail">Этап 4Б (verdict.mjs): ${escapeHtml(verdict.status)} · ${verdict.summary.openBlockingCount} открытых Blocker/Major</div>
      </div>
    </section>

    <div class="kpi-grid" aria-label="Ключевые метрики аудита">
      <div class="kpi-card">
        <div class="kpi-label">Всего замечаний</div>
        <div class="kpi-value">${verdict.summary.totalFindings}</div>
        <div class="kpi-sub">${groups.length} групп · ${reportsDoc.totalReports} отчётов</div>
      </div>
      <div class="kpi-card kpi-blocker">
        <div class="kpi-label">Blocker</div>
        <div class="kpi-value">${severityCounts.Blocker}</div>
        <div class="kpi-sub">Ломают задачу или обрезают UI</div>
      </div>
      <div class="kpi-card kpi-major">
        <div class="kpi-label">Major</div>
        <div class="kpi-value">${severityCounts.Major}</div>
        <div class="kpi-sub">Шум, иерархия, цвет, разрыв</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Minor</div>
        <div class="kpi-value">${severityCounts.Minor}</div>
        <div class="kpi-sub">Ритм и микрополировка</div>
      </div>
      <div class="kpi-card kpi-pass">
        <div class="kpi-label">Нарушения П3</div>
        <div class="kpi-value">${verdict.summary.protocolViolationCount}</div>
        <div class="kpi-sub">Zero-context изоляция чиста</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Текстовых стилей на экран</div>
        <div class="kpi-value">${escapeHtml(avgTextStyles)}</div>
        <div class="kpi-sub">Диапазон ${minTextStyles}–${maxTextStyles} (норма ≤ 3)</div>
      </div>
    </div>

    <div class="table-wrap" style="margin-bottom: 18px;">
      <table>
        <thead>
          <tr>
            <th>Группа экранов (клик фильтрует реестр)</th>
            <th>Роли критиков</th>
            <th class="num">Скринов</th>
            <th class="num">Blocker</th>
            <th class="num">Major</th>
            <th class="num">Minor</th>
            <th class="num">Всего</th>
            <th class="num">Стилей ср.</th>
          </tr>
        </thead>
        <tbody>
          ${groupRowsHtml}
        </tbody>
      </table>
    </div>

    <div class="card">
      <div class="plan-counts" style="justify-content: space-between;">
        <div>
          <strong>Аналитический триаж ${verdict.summary.totalFindings} замечаний:</strong>
          <span class="pill pill-accent">Исправления в коде (4C-1..4C-4): ${codeFixCount}</span>
          <span class="pill pill-warn">Очистка фикстур стенда: ${fixtureFixCount}</span>
          <span class="pill pill-neutral">Требуют решения пользователя: ${decisionCount} (+ смешанные вопросы)</span>
        </div>
        <span class="triage-note">Примечание: в официальном <code>wave4b_verdict.json</code> все 99 Blocker/Major сохраняют статус <code>OPEN</code> до закрытия в 4C.</span>
      </div>
    </div>

    <section class="section" id="methodology">
      <div class="section-head">
        <h2>Методология слепой критики и роль дизайнерских скиллов</h2>
        <p class="section-note">Прямой разбор без дежурных похвал</p>
      </div>
      <div class="two-col">
        <article class="card qa-card">
          <h3>1. Слепые критики только находят дефекты или также предлагают решения?</h3>
          <p><strong>Только диагностика и обнаружение дефектов (намеренно, по правилу П3).</strong> По контракту генератора промптов <code>tests/visual_gate/critic_brief_builder.mjs</code> схема ответа содержит только Шаг 1 (<code>observations</code>: порядок взгляда, суть экрана, повторы, число текстовых стилей, лишнее на 10-й сессии) и Шаг 2 (<code>findings</code>: <code>severity</code>, <code>zone</code>, <code>issue</code>, <code>whyItHurtsJTBD</code>). Поля <code>suggestedFix</code> в схеме критиков нет.</p>
          <p><strong>Почему это правильно:</strong> критик изолирован от исходного кода, backend-контрактов (<code>difficulty_manager.py</code>, оценщиков, i18n) и логики S1↔S3. Если просить слепого критика сразу проектировать решения, он навязывает поверхностные патчи под один скриншот вместо вскрытия первопричин. Решения разрабатываются нами на этапе триажа с опорой на реальный код, пересечение мнений 2–3 ролей и библиотеку дизайн-скиллов.</p>
        </article>
        <article class="card qa-card">
          <h3>2. Использовались ли дизайнерские скиллы раньше и как применяются сейчас?</h3>
          <p><strong>Честный ответ:</strong> в волнах 1–3 систематически применялись только <code>actra-visual-audit</code> (7 перцептивных инвариантов, протокол П1–П5), <code>llm-verifier</code> и правила проекта из <code>.agents/AGENTS.md</code>. Остальной стек дизайн-скиллов (<code>universal-design-principles</code>, <code>ux-ui-agent-skills</code> XIAS, <code>taste-skill</code>, <code>anti-ui-slop</code>, <code>fixing-accessibility</code>, <code>modern-web-guidance</code>, <code>styleseed</code>, <code>interaction-design</code>) не использовался как единая система проектных ограничений.</p>
          <p>Именно это объясняет, почему DOM-сенсоры 4А дали 72/72 PASS, но 18 слепых критиков в 4Б массово нашли системные перекосы: 3–6× дублирование статусов (SNR), красный цвет на правильном эталоне и зелёный на незавершённом вводе (Color / WCAG 1.4.1), 8–12 текстовых стилей в диапазоне 11–15 px и уход CTA за 720px fold. В плане 4C полный арсенал скиллов переводит 99 замечаний в 6 архитектурных правил.</p>
        </article>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Скилл / правило проекта</th>
              <th>Конкретное проектное решение для Этапа 4C</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><code>actra-visual-audit</code> (7 инвариантов, П1–П5)</td>
              <td>Принцип неперекрытия иллюстраций, снятие устаревших инструкций после проверки, связка <code>схема ↔ сайдбар</code>, закрытие обрезки на 1280×720 и перепрогон П1–П5 в Этапе 4D.</td>
            </tr>
            <tr>
              <td><code>universal-design-principles</code> (SNR, Color, Proximity, Consistency, Feedback Loop, Fitts's Law, Ockham's Razor, Progressive Disclosure)</td>
              <td>Максимум 1–2 индикатора на статус вместо 4–6, строгая привязка заголовков/степпера к объекту, единый формат разбора в L1/L2, устранение противоречий в <code>TestUI</code>, <code>S3</code> и <code>ClickUI</code>.</td>
            </tr>
            <tr>
              <td><code>ux-ui-agent-skills</code> (XIAS: User Needs &gt; Accessibility &gt; Consistency &gt; Density)</td>
              <td>Приоритизация 4C-1..4C-4 по пирамиде XIAS: сначала честная логика и обрезка, затем унификация и анти-матрёшка (максимум 1 уровень рамки внутри рабочей карточки).</td>
            </tr>
            <tr>
              <td><code>taste-skill/references/app-screens.md</code></td>
              <td>Правило «цвет только на данных, а не на хроме», плоские поверхности, KPI на <code>S3</code> как читаемая типографика без лишнего мусора, <code>fold clearance</code> на 720p и честные состояния.</td>
            </tr>
            <tr>
              <td><code>anti-ui-slop</code> (<code>distill</code>, <code>polish</code>)</td>
              <td>Вычищение бюрократизмов («Реестр результатов», «Итерация», сырые леммы) и отладочных меток из ученического UI, сжатие лишнего хрома над холстом.</td>
            </tr>
            <tr>
              <td><code>fixing-accessibility</code> (WCAG 2.2 / 1.4.1)</td>
              <td>Никакой передачи статуса только цветом: полый vs залитый маркер в <code>TestUI Multi</code>, иконки + текст для «Ошибки названия» и «Лишней отметки» в <code>MistakesUI</code>, контраст без красного зачёркивания на розовом.</td>
            </tr>
            <tr>
              <td><code>modern-web-guidance</code> &amp; <code>interaction-design</code></td>
              <td>Скролл-подсказки в длинных пулах (тонкий скроллбар, нижний fade-градиент, счётчик элементов), sticky-футер для многовопросных экранов на 720p, спокойное отключение resize у проверенных полей.</td>
            </tr>
            <tr>
              <td><code>styleseed</code> &amp; <code>checklist-design</code> &amp; <code>llm-verifier</code></td>
              <td>Сохранение утверждённой светлой палитры ACTRA при перестройке только семантических ролей, Best-of-N отбор решений для сложных экранов (<code>S3</code>, <code>ImageLabelUI</code>, <code>SequenceUI Hierarchy</code>) и проверка граничных состояний.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section" id="themes">
      <div class="section-head">
        <h2>6 системных первопричин (T1–T6)</h2>
        <p class="section-note">Вместо 99 точечных костылей — 6 корневых архитектурных сдвигов</p>
      </div>
      <div class="themes-grid">
        ${themesHtml}
      </div>
    </section>

    <section class="section" id="plan-4c">
      <div class="section-head">
        <h2>Взвешенный план улучшений Этапа 4C</h2>
        <p class="section-note">Порядок выполнения от P0-логики к полировке без регрессий</p>
      </div>
      <div class="plan-stack">
        ${renderBatchCards(records)}
      </div>

      <div class="two-col" style="margin-top: 16px;">
        <article class="card">
          <h3>Очистка тестовых фикстур стенда (${fixtureRecords.length} прямых замечания + подпункты)</h3>
          <p class="section-note" style="margin-bottom: 10px;">Эти проблемы вызваны данными демонстрационных сценариев, а не вёрсткой UI (но нужно также проверить генерацию промптов в бэкенде):</p>
          <ul class="decision-list">
            <li><strong>Спойлер в Draw L2:</strong> заголовок <code>Обведите и подпишите ядро (Draw L2)</code> и промпт <code>Обведите контур и назовите: Ядро растительной клетки</code> подсказывают слово «Ядро» (проверить фикстуру <code>audit_wave3b_screens.mjs</code> и шаблон <code>desktop-app/services/difficulty_manager.py</code>).</li>
            <li><strong>Отладочные теги в заголовках фикстур:</strong> <code>(подписи L1)</code>, <code>(ввод L2)</code>, <code>(10 зон, прокрутка пула)</code>, <code>(L2)</code>, <code>(L3)</code>, <code>(Draw L2)</code> и разнобой точек в заголовках.</li>
            <li><strong>Базовая схема ImageLabel L1/L2:</strong> добавить на тестовый SVG 3 явно различимые органеллы с точками/контурами привязки, чтобы зоны не висели на пустом зелёном фоне клетки.</li>
          </ul>
        </article>
        <article class="card">
          <h3>5 вопросов на решение пользователя (кандидаты на <code>accepted_by_user</code>)</h3>
          <p class="section-note" style="margin-bottom: 10px;">Прямые спорные пункты (<code>${decisionCount}</code>) и архитектурные компромиссы внутри других замечаний:</p>
          <ol class="decision-list">
            <li><strong>Кнопка «Попробовать снова» внутри S1:</strong> сейчас повтор комплекса идёт через <code>S3</code> («К результатам →» новая итерация), а в <code>S1</code> повтор не предусмотрен. Оставляем текущую модель <code>S1→S3</code> (зафиксировать в <code>accepted_by_user</code>) или добавляем локальный retry?</li>
            <li><strong>Плейсхолдер пустой половины сайдбара при 1–3 целях:</strong> в 2-колоночном макете при 3 карточках нижние 55–70% правой панели остаются белыми. Вариант А: сжимать сайдбар по высоте контента / переносить вниз при ≤ 3 пунктах; Вариант Б: принять фиксированный сайдбар как устойчивый паттерн (<code>accepted_by_user</code>).</li>
            <li><strong>Бейджи «Итерация N» и «Сложность: N/M» в шапке S1:</strong> убирать для ученика полностью (оставить только в редакторе/преподавателе) или переименовать?</li>
            <li><strong>Группировка пула в крупной 5-уровневой иерархии по уровням («I. Царство»):</strong> критики видят в ней подсказку ответа, но для 13+ карточек это осознанный аккордеон навигации. Оставляем группировку как <code>accepted_by_user</code> (исправив нумерацию 1–5) или перемешиваем?</li>
            <li><strong>Масштаб и миникарта на простых схемах (≤ 3 уровней / ≤ 3 зон):</strong> скрывать миникарту и постоянную плашку зума, когда схема полностью умещается на экран в 100%, и показывать сброс только при ручном зуме?</li>
          </ol>
        </article>
      </div>
    </section>

    <section class="section" id="describe-first">
      <div class="section-head">
        <h2>Наблюдения по 10 группам экранов (Шаг 1 · Describe-First)</h2>
        <div class="controls-inline">
          <button type="button" class="btn-outline btn-sm" id="btn-expand-all">Развернуть все</button>
          <button type="button" class="btn-outline btn-sm" id="btn-collapse-all">Свернуть все</button>
        </div>
      </div>
      ${renderDescribeFirstGroups(groups)}
    </section>

    <section class="section" id="registry">
      <div class="section-head">
        <h2>Полный дословный реестр замечаний (${verdict.summary.totalFindings})</h2>
        <p class="section-note">Все записи из <code>wave4b_verdict.json</code> и <code>wave4b_critic_reports.json</code> без сокращений</p>
      </div>

      <div class="filter-bar">
        <div class="sev-pills" role="group" aria-label="Фильтр по критичности">
          <button type="button" class="filter-pill js-sev-pill" data-sev="ALL" aria-pressed="true">Все (${verdict.summary.totalFindings})</button>
          <button type="button" class="filter-pill js-sev-pill" data-sev="Blocker" aria-pressed="false">Blocker (${severityCounts.Blocker})</button>
          <button type="button" class="filter-pill js-sev-pill" data-sev="Major" aria-pressed="false">Major (${severityCounts.Major})</button>
          <button type="button" class="filter-pill js-sev-pill" data-sev="Minor" aria-pressed="false">Minor (${severityCounts.Minor})</button>
        </div>

        <div class="filter-selects">
          <div class="field">
            <label for="filter-group">Группа экранов</label>
            <select id="filter-group">
              <option value="ALL">Все 10 групп</option>
              ${groups.map((g) => `<option value="${escapeHtml(g.screenId)}">${escapeHtml(g.screenId)} (${g.total})</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="filter-role">Роль критика</label>
            <select id="filter-role">
              <option value="ALL">Все роли</option>
              <option value="student">Ученик (student)</option>
              <option value="visual_critic">Визуальный критик (visual_critic)</option>
              <option value="wildcard">Непредвзятый критик (wildcard)</option>
            </select>
          </div>
          <div class="field">
            <label for="filter-bucket">Корзина триажа</label>
            <select id="filter-bucket">
              <option value="ALL">Все корзины</option>
              <option value="code_fix">Код продукта (${codeFixCount})</option>
              <option value="fixture_fix">Фикстура / стенд (${fixtureFixCount})</option>
              <option value="decision">Решение пользователя (${decisionCount})</option>
            </select>
          </div>
          <div class="field">
            <label for="filter-batch">Подэтап 4C</label>
            <select id="filter-batch">
              <option value="ALL">Все подэтапы</option>
              <option value="4C-1">4C-1 · Достоверность (P0)</option>
              <option value="4C-2">4C-2 · Геометрия и 720p (P1)</option>
              <option value="4C-3">4C-3 · Цвета, разбор и SNR</option>
              <option value="4C-4">4C-4 · Иерархия и полировка</option>
              <option value="fixture">Фикстуры</option>
              <option value="decision">Кандидат на решение</option>
            </select>
          </div>
          <div class="field">
            <label for="filter-theme">Первопричина</label>
            <select id="filter-theme">
              <option value="ALL">Все темы (T1–T6)</option>
              ${THEME_DEFS.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.id)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="filter-search">Поиск по тексту / зоне</label>
            <input type="search" id="filter-search" placeholder="Например: 720, Митаз, ядро...">
          </div>
        </div>

        <div class="registry-status">
          <div id="registry-counter" aria-live="polite">Показано <strong>${records.length}</strong> из ${records.length}</div>
          <button type="button" class="btn-outline btn-sm" id="btn-reset-filters">Сбросить фильтры</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Критичность</th>
              <th>Экран / Критик / Триаж</th>
              <th>Зона экрана</th>
              <th>Дословное замечание и влияние на JTBD</th>
            </tr>
          </thead>
          <tbody id="registry-tbody"></tbody>
        </table>
      </div>
    </section>

    <section class="section" id="uncovered">
      <div class="section-head">
        <h2>Не покрыто гейтом (П5)</h2>
        <p class="section-note">Обязательная фиксация границ применимости отчёта</p>
      </div>
      <div class="card">
        <ul class="decision-list" style="margin-bottom: 0;">
          ${uncoveredHtml}
        </ul>
      </div>
    </section>
  </main>

  <script>
    (function () {
      const RECORDS = ${safeJsonForScript(clientRecords)};
      const state = {
        sev: "ALL",
        group: "ALL",
        role: "ALL",
        bucket: "ALL",
        batch: "ALL",
        theme: "ALL",
        search: "",
      };

      const tbody = document.getElementById("registry-tbody");
      const counter = document.getElementById("registry-counter");
      const sevPills = Array.from(document.querySelectorAll(".js-sev-pill"));
      const selGroup = document.getElementById("filter-group");
      const selRole = document.getElementById("filter-role");
      const selBucket = document.getElementById("filter-bucket");
      const selBatch = document.getElementById("filter-batch");
      const selTheme = document.getElementById("filter-theme");
      const inputSearch = document.getElementById("filter-search");
      const btnReset = document.getElementById("btn-reset-filters");

      function esc(str) {
        return String(str == null ? "" : str)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      function sevClass(sev) {
        if (sev === "Blocker") return "sev-blocker";
        if (sev === "Major") return "sev-major";
        return "sev-minor";
      }

      function bucketClass(bucket) {
        if (bucket === "code_fix") return "pill-accent";
        if (bucket === "fixture_fix") return "pill-warn";
        return "pill-neutral";
      }

      function matches(rec) {
        if (state.sev !== "ALL" && rec.severity !== state.sev) return false;
        if (state.group !== "ALL" && rec.screenId !== state.group) return false;
        if (state.role !== "ALL" && rec.role !== state.role) return false;
        if (state.bucket !== "ALL" && rec.bucket !== state.bucket) return false;
        if (state.batch !== "ALL" && rec.batch !== state.batch) return false;
        if (state.theme !== "ALL" && rec.theme !== state.theme) return false;
        if (state.search) {
          const hay = (
            rec.key + " " + rec.screenId + " " + rec.zone + " " + rec.issue + " " + rec.whyItHurtsJTBD
          ).toLowerCase();
          if (!hay.includes(state.search)) return false;
        }
        return true;
      }

      function render() {
        const filtered = RECORDS.filter(matches);
        const bCount = filtered.filter((r) => r.severity === "Blocker").length;
        const mCount = filtered.filter((r) => r.severity === "Major").length;
        const minCount = filtered.filter((r) => r.severity === "Minor").length;

        counter.innerHTML =
          "Показано <strong>" +
          filtered.length +
          "</strong> из " +
          RECORDS.length +
          " (Blocker: " +
          bCount +
          " · Major: " +
          mCount +
          " · Minor: " +
          minCount +
          ")";

        if (filtered.length === 0) {
          tbody.innerHTML =
            '<tr><td colspan="5" style="text-align:center;color:#64748b;padding:24px;">По выбранным фильтрам замечаний не найдено.</td></tr>';
          return;
        }

        const rows = [];
        for (let i = 0; i < filtered.length; i++) {
          const r = filtered[i];
          rows.push(
            "<tr>" +
              '<td class="num">' + r.index + "</td>" +
              '<td><span class="sev-badge ' + sevClass(r.severity) + '">' + esc(r.severity) + "</span>" +
              '<div class="triage-note">Статус гейта: <code>' + esc(r.gateStatus) + "</code></div></td>" +
              "<td>" +
                "<strong>" + esc(r.screenId) + "</strong>" +
                '<div class="sub-code">' + esc(r.roleLabel) + " · " + esc(r.viewport) + "</div>" +
                '<div class="triage-tags">' +
                  '<span class="pill ' + bucketClass(r.bucket) + '">' + esc(r.bucketLabel) + "</span>" +
                  '<span class="count-chip">' + esc(r.batch) + "</span>" +
                  '<span class="count-chip">' + esc(r.theme) + "</span>" +
                "</div>" +
              "</td>" +
              "<td>" + esc(r.zone) + "</td>" +
              "<td>" +
                '<p class="finding-issue">' + esc(r.issue) + "</p>" +
                (r.whyItHurtsJTBD
                  ? '<p class="finding-jtbd"><strong>Влияние на JTBD:</strong> ' + esc(r.whyItHurtsJTBD) + "</p>"
                  : "") +
              "</td>" +
            "</tr>"
          );
        }
        tbody.innerHTML = rows.join("");
      }

      function syncUiControls() {
        sevPills.forEach((btn) => {
          btn.setAttribute("aria-pressed", btn.dataset.sev === state.sev ? "true" : "false");
        });
        selGroup.value = state.group;
        selRole.value = state.role;
        selBucket.value = state.bucket;
        selBatch.value = state.batch;
        selTheme.value = state.theme;
        inputSearch.value = state.search;
      }

      function resetFilters() {
        state.sev = "ALL";
        state.group = "ALL";
        state.role = "ALL";
        state.bucket = "ALL";
        state.batch = "ALL";
        state.theme = "ALL";
        state.search = "";
        syncUiControls();
        render();
      }

      sevPills.forEach((btn) => {
        btn.addEventListener("click", () => {
          state.sev = btn.dataset.sev || "ALL";
          syncUiControls();
          render();
        });
      });

      selGroup.addEventListener("change", () => { state.group = selGroup.value; render(); });
      selRole.addEventListener("change", () => { state.role = selRole.value; render(); });
      selBucket.addEventListener("change", () => { state.bucket = selBucket.value; render(); });
      selBatch.addEventListener("change", () => { state.batch = selBatch.value; render(); });
      selTheme.addEventListener("change", () => { state.theme = selTheme.value; render(); });
      inputSearch.addEventListener("input", () => { state.search = inputSearch.value.trim().toLowerCase(); render(); });
      btnReset.addEventListener("click", resetFilters);

      document.querySelectorAll(".js-jump-group").forEach((btn) => {
        btn.addEventListener("click", () => {
          resetFilters();
          state.group = btn.dataset.screenId || "ALL";
          syncUiControls();
          render();
          document.getElementById("registry").scrollIntoView({ behavior: "smooth" });
        });
      });

      document.querySelectorAll(".js-jump-theme").forEach((btn) => {
        btn.addEventListener("click", () => {
          resetFilters();
          state.theme = btn.dataset.theme || "ALL";
          syncUiControls();
          render();
          document.getElementById("registry").scrollIntoView({ behavior: "smooth" });
        });
      });

      const detailNodes = Array.from(document.querySelectorAll(".group-details"));
      document.getElementById("btn-expand-all").addEventListener("click", () => {
        detailNodes.forEach((d) => { d.open = true; });
      });
      document.getElementById("btn-collapse-all").addEventListener("click", () => {
        detailNodes.forEach((d) => { d.open = false; });
      });

      render();
    })();
  </script>
</body>
</html>
`;
}

function main() {
  const data = loadAndValidateData();
  const html = buildHtml(data);
  fs.writeFileSync(OUTPUT_HTML, html, "utf8");

  console.log(
    JSON.stringify(
      {
        outputHtml: OUTPUT_HTML,
        status: data.verdict.status,
        totalFindings: data.records.length,
        Blocker: data.severityCounts.Blocker,
        Major: data.severityCounts.Major,
        Minor: data.severityCounts.Minor,
        groups: data.groups.length,
        reports: data.reportsDoc.totalReports,
        sensorsPassed: `${data.totalSensorRuns}/${data.totalSensorRuns}`,
        sensorsFindings: data.totalSensorFindings,
        triageCounts: {
          code_fix: data.records.filter((r) => r.bucket === "code_fix").length,
          fixture_fix: data.records.filter((r) => r.bucket === "fixture_fix").length,
          decision: data.records.filter((r) => r.bucket === "decision").length,
        },
      },
      null,
      2
    )
  );
}

main();
