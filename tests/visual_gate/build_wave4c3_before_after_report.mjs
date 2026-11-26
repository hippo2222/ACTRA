import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const VG_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate");
const BEFORE_DIR = path.join(VG_DIR, "wave4c3_before");
const AFTER_DIR = path.join(VG_DIR, "wave4c3_after");
const OUTPUT_HTML = path.join(VG_DIR, "wave4c3_before_after.html");

const WAVE4C3_FINDING_KEYS = [
  "imagelabel_ui:student:finding_3",
  "imagelabel_ui:student:finding_6",
  "imagelabel_ui:student:finding_7",
  "imagelabel_ui:visual_critic:finding_3",
  "imagelabel_ui:visual_critic:finding_8",
  "click_ui:student:finding_2",
  "click_ui:student:finding_3",
  "click_ui:student:finding_6",
  "click_ui:visual_critic:finding_1",
  "click_ui:visual_critic:finding_2",
  "click_ui:visual_critic:finding_4",
  "draw_ui:student:finding_1",
  "draw_ui:student:finding_3",
  "draw_ui:student:finding_5",
  "draw_ui:visual_critic:finding_2",
  "draw_ui:visual_critic:finding_4",
  "draw_ui:visual_critic:finding_5",
  "draw_ui:visual_critic:finding_6",
  "sequence_hierarchy_core:student:finding_2",
  "sequence_hierarchy_core:student:finding_3",
  "sequence_hierarchy_core:student:finding_4",
  "sequence_hierarchy_core:student:finding_5",
  "sequence_hierarchy_core:student:finding_6",
  "sequence_hierarchy_core:visual_critic:finding_3",
  "sequence_hierarchy_core:visual_critic:finding_4",
  "sequence_hierarchy_core:visual_critic:finding_5",
  "sequence_hierarchy_advanced:visual_critic:finding_4",
  "sequence_hierarchy_advanced:visual_critic:finding_5",
  "sequence_hierarchy_advanced:wildcard:finding_3",
  "sequence_hierarchy_advanced:wildcard:finding_4",
  "open_answer_variants:student:finding_2",
  "open_answer_variants:student:finding_3",
  "open_answer_variants:student:finding_7",
  "open_answer_variants:visual_critic:finding_2",
  "open_answer_variants:visual_critic:finding_3",
  "test_ui_variants:student:finding_4",
  "test_ui_variants:wildcard:finding_5",
  "mistakes_ui_control:visual_critic:finding_1",
  "mistakes_ui_control:visual_critic:finding_2",
  "mistakes_ui_control:visual_critic:finding_3",
  "mistakes_ui_control:visual_critic:finding_4",
  "sequence_classic_control:wildcard:finding_1",
  "sequence_classic_control:wildcard:finding_3",
  "sequence_classic_control:wildcard:finding_4",
];

const ROLE_LABELS = {
  student: "Ученик / студент",
  visual_critic: "Визуальный критик",
  wildcard: "Непредвзятый критик",
};

const CLUSTERS = [
  { id: "all", label: "Все сценарии" },
  { id: "imagelabel", label: "ImageLabelUI" },
  { id: "click_draw", label: "ClickUI / DrawUI" },
  { id: "hierarchy", label: "SequenceUI Иерархии" },
  { id: "open_answer", label: "OpenAnswerUI" },
  { id: "test_ui", label: "TestUI" },
  { id: "mistakes", label: "MistakesUI" },
  { id: "sequence_classic", label: "SequenceUI Classic" },
];

const PAIRS = [
  {
    id: "imagelabel_l1_after",
    cluster: "imagelabel",
    module: "ImageLabelUI L1 (после проверки)",
    title: "1. ImageLabelUI L1: номера зон, единый мягкий разбор и частичный вердикт",
    file: "vg_w3b_imagelabel_l1_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "imagelabel_ui:student:finding_3",
      "imagelabel_ui:student:finding_6",
      "imagelabel_ui:student:finding_7",
      "imagelabel_ui:visual_critic:finding_3",
      "imagelabel_ui:visual_critic:finding_8",
    ],
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
      "frontend/S1/task-renderer.js",
      "tests/visual_gate/audit_wave3b_screens.mjs",
    ],
    beforeSummary:
      "В заголовке стояла метка «(подписи L1)». Зоны на схеме заливались ярким зелёным/красным без номеров, а в футере при 1 из 3 верных горел красный бейдж «Неверно».",
    afterSummary:
      "Заголовок очищен до «Строение растительной клетки». На зонах добавлены угловые бейджи 1–3, мягкие контуры и эталон «✓ Митохондрия»; в футере жёлтый статус «Метки: 1 из 3 верно», сигнал повтора и согласованная кнопка «Следующее».",
    notes: [
      "ДО: L1 и L2 использовали разные стили зон, номера 1–3 в сайдбаре не считывались на холсте, а частичный результат отмечался как полный провал.",
      "ПОСЛЕ: добавлены .lvl1-zone-index (1..N), единая палитра с L2 и эталон внутри ошибочной карточки; при назначенном #toolbar-retry-cue («Задание вернётся через пару шагов для закрепления») кнопка #next-task-btn честно ведёт к «Следующее», а не «К результатам».",
    ],
    beforeTagCaption: "Заливка L1 без номеров 1–3, метка «(подписи L1)» и красный «Неверно»",
    afterTagCaption: "Угловые индексы 1–3, «Метки: 1 из 3 верно», повтор и кнопка «Следующее»",
  },
  {
    id: "imagelabel_l1_dense_after",
    cluster: "imagelabel",
    module: "ImageLabelUI L1 (плотная 10 зон)",
    title: "2. ImageLabelUI (10 зон): мягкий разбор, номера 1–10 и «Метки: 8 из 10 верно»",
    file: "vg_w3b_imagelabel_l1_dense_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "imagelabel_ui:student:finding_3",
      "imagelabel_ui:student:finding_7",
      "imagelabel_ui:visual_critic:finding_3",
      "imagelabel_ui:visual_critic:finding_8",
    ],
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
      "tests/visual_gate/audit_wave3b_screens.mjs",
    ],
    beforeSummary:
      "В шапке выводилась тестовая пометка «(10 зон, прокрутка пула)». Десять карточек были плотно залиты зелёным и красным без номеров 1–10 и без эталона в зонах 9 и 10.",
    afterSummary:
      "Заголовок заменён на «Органеллы растительной клетки». На карточках стоят номера 1–10, в зонах 9–10 указаны «✓ Ядрышко» и «✓ Рибосомы 80S», внизу жёлтый бейдж «Метки: 8 из 10 верно».",
    notes: [
      "ДО: тёмно-зелёные/красные заливки визуально дробили холст и не давали сопоставить правую панель со схемой.",
      "ПОСЛЕ: единые светлые тона с угловыми индексами 1–10 связывают холст с «Результатами по меткам» без яркого цветового шума.",
    ],
    beforeTagCaption: "Сплошные заливки, тестовое название в шапке и «Неверно» при 8 из 10",
    afterTagCaption: "Чистое название, индексы 1–10 с эталонами в 9–10 и «Метки: 8 из 10 верно»",
  },
  {
    id: "imagelabel_l2_after",
    cluster: "imagelabel",
    module: "ImageLabelUI L2 (ввод текста)",
    title: "3. ImageLabelUI L2: единый стиль с L1 и янтарный статус «Метки: 2 из 3 верно»",
    file: "vg_w3b_imagelabel_l2_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "imagelabel_ui:student:finding_6",
      "imagelabel_ui:student:finding_7",
      "imagelabel_ui:visual_critic:finding_8",
    ],
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
      "frontend/S1/task-renderer.js",
      "tests/visual_gate/audit_wave3b_screens.mjs",
    ],
    beforeSummary:
      "Шапка содержала «(ввод L2)», эталон внутри зоны 2 оформлялся иначе, чем в L1, а внизу при 2 из 3 верных показывался красный бейдж «Неверно».",
    afterSummary:
      "Заголовок «Строение растительной клетки». Зоны 1–3 используют общую с L1 функцию resolveZoneEntryStatus, эталон «✓ Митохондрия» свободно помещается внутри красной рамки зоны 2, в футере «Метки: 2 из 3 верно», сигнал повтора и кнопка «Следующее».",
    notes: [
      "ДО: расхождение правил отображения L1 и L2 затрудняло перенос навыка между уровнями сложности.",
      "ПОСЛЕ: правила зон и сайдбара сведены в общий рендер; компактный отступ ввода и строки «✓ Митохондрия» в зоне 2 убрал касание нижней границы, а кнопка футера при активном Smart Retry показывает «Следующее».",
    ],
    beforeTagCaption: "Пометка «(ввод L2)» в заголовке и красный статус «Неверно» при 2/3",
    afterTagCaption: "Чистая зона 2 «✓ Митохондрия», общая палитра и «Метки: 2 из 3 верно»",
  },
  {
    id: "click_after",
    cluster: "click_draw",
    module: "ClickUI L1 (ошибка клика)",
    title: "4. ClickUI L1: разведение терминов «Пропущено» и «Отметка №1 (мимо)»",
    file: "vg_w3b_click_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["click_ui:student:finding_2", "click_ui:visual_critic:finding_4"],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js", "frontend/assets/locales/{ru,en,uk}.json"],
    beforeSummary:
      "Панель справа называлась «Реестр результатов». На карточке 1 стояло «Отметка не была поставлена», а клик ученика дублировался ниже как «Лишняя отметка №1».",
    afterSummary:
      "Заголовок «Разбор ответа». Цель 1 поясняет «Цель не найдена — отметка попала мимо», блок ниже переименован в «Неточные отметки» с «Отметка №1 (мимо)», в футере добавлен сигнал повтора.",
    notes: [
      "ДО: при одном клике мимо цели формулировки «не была поставлена» и «лишняя отметка» противоречили друг другу.",
      "ПОСЛЕ: при единственном неверном клике текст честно фиксирует промах мимо цели, а на эталонном снимке синяя точка 1 выделена белым контуром.",
    ],
    beforeTagCaption: "«Реестр результатов», «Отметка не была поставлена» и «Лишние отметки»",
    afterTagCaption: "«Разбор ответа», «отметка попала мимо», «Отметка №1 (мимо)» и повтор",
  },
  {
    id: "click_l2_after",
    cluster: "click_draw",
    module: "ClickUI L2 (разбор с подписями)",
    title: "5. ClickUI L2: снятие дублей подписей, синий статус контура 2 и крупнее схемы",
    file: "vg_w3b_click_l2_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "click_ui:student:finding_3",
      "click_ui:student:finding_6",
      "click_ui:visual_critic:finding_1",
      "click_ui:visual_critic:finding_2",
      "click_ui:visual_critic:finding_4",
    ],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js", "tests/clickui_result_registry.test.mjs"],
    beforeSummary:
      "Под снимками дублировались списки «Названия пользователя / Эталонные названия». Пункт 2 горел красным несмотря на попадание в митохондрию, а подпись «Ядро» не подтверждалась в карточке 1.",
    afterSummary:
      "Нижние списки-дубли убраны, диаграммы заняли освободившееся место. В карточке 1 показано «Подпись верна: «Ядро»», а пункт 2 перекрашен в голубой цвет (контур найден, неверна подпись).",
    notes: [
      "ДО: «Область 1/2» под снимком конфликтовала с «Точка 1/2» и в точности повторяла содержимое правого сайдбара.",
      "ПОСЛЕ: 5-ролевая цветовая семантика отделяет ошибку подписи (голубой маркер 2, жёлтая пилюля) от промаха (красный).",
    ],
    beforeTagCaption: "Дубли списков под снимками, красный маркер 2 и метка «(L2)» в шапке",
    afterTagCaption: "Увеличенные схемы без дублей, голубой маркер 2 и «Подпись верна: «Ядро»»",
  },
  {
    id: "click_l3_after",
    cluster: "click_draw",
    module: "ClickUI L3 (контур + подпись)",
    title: "6. ClickUI L3: устранение дубля «Контур 1: Ядро» и очистка названия в шапке",
    file: "vg_w3b_click_l3_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "click_ui:student:finding_3",
      "click_ui:student:finding_6",
      "click_ui:visual_critic:finding_2",
    ],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js", "tests/visual_gate/audit_wave3b_screens.mjs"],
    beforeSummary:
      "В шапке стояло «Обведите и подпишите ядро (L3)». Под обеими схемами дублировались блоки «Контур 1: Ядро», сжимая рабочие изображения.",
    afterSummary:
      "Шапка показывает «Строение растительной клетки». Нижние блоки «Названия пользователя / Эталонные названия» скрыты в пользу единого «Разбора ответа» с «Подпись верна: «Ядро»».",
    notes: [
      "ДО: пользовательский и эталонный списки под снимками повторяли очевидный ответ и уменьшали область просмотра контура.",
      "ПОСЛЕ: проверка контура (90.1%, порог 75%) и подтверждение подписи сгруппированы в одной карточке справа.",
    ],
    beforeTagCaption: "Заголовок с «(L3)», «Реестр результатов» и два списка-дубля под схемами",
    afterTagCaption: "Чистое название, крупнее схемы и единая карточка с подтверждением подписи",
  },
  {
    id: "draw_l2_before",
    cluster: "click_draw",
    module: "DrawUI L2 (до проверки)",
    title: "7. DrawUI L2: снятие спойлера «ядро» и нейтрально-синяя палитра рисования",
    file: "vg_w3b_draw_l2_before_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "draw_ui:student:finding_1",
      "draw_ui:visual_critic:finding_4",
      "draw_ui:visual_critic:finding_5",
    ],
    codeFiles: [
      "frontend/ClickUI/ClickUI.web.js",
      "desktop-app/services/difficulty_manager.py",
      "tests/visual_gate/audit_wave3b_screens.mjs",
    ],
    beforeSummary:
      "Шапка «Обведите и подпишите ядро (Draw L2)» и текст справа «Обведите контур и назовите: Ядро растительной клетки.» сразу выдавали ответ, а активный контур был зелёным как цвет оценки «верно».",
    afterSummary:
      "Заголовок «Строение растительной клетки», инструкция «Обведите выделенную органеллу на схеме и подпишите её название.», контур и маркер 1 переведены на сине-бирюзовую палитру до проверки.",
    notes: [
      "ДО: студент списывал готовое слово «Ядро» из заголовка и инструкции, а зелёный контур создавал иллюзию уже зачтённого ответа.",
      "ПОСЛЕ: спойлер и жаргон «Draw L2» убраны из промпта и фикстур, а --color-precheck-contour чётко отделяет черновой ввод от финальной проверки.",
    ],
    beforeTagCaption: "Спойлер «Ядро» в шапке/подсказке и зелёный контур до проверки",
    afterTagCaption: "Промпт без спойлера, сине-бирюзовый контур рисования и нейтральный маркер 1",
  },
  {
    id: "draw_after",
    cluster: "click_draw",
    module: "DrawUI L1 (после проверки)",
    title: "8. DrawUI L1: белый подслой контура и заголовок «Разбор ответа»",
    file: "vg_w3b_draw_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["draw_ui:visual_critic:finding_2"],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js"],
    beforeSummary:
      "Правая панель называлась «Реестр результатов», а на схеме фиолетовый и зелёный контуры прилегали к тёмным границам клетки без контрастной подложки.",
    afterSummary:
      "Заголовок заменён на «Разбор ответа», под путями рисования в _appendReviewPath добавлена белая подложка (.clickui-halo-underlay) с чётким контрастом контура и бейджа «76.8%».",
    notes: [
      "ДО: казённое название «Реестр результатов» дублировалось во всех режимах ClickUI/DrawUI.",
      "ПОСЛЕ: единый «Разбор ответа» и белое гало под SVG-путём улучшают читаемость на плотных иллюстрациях.",
    ],
    beforeTagCaption: "«Реестр результатов» и контур без белой подложки",
    afterTagCaption: "«Разбор ответа» и контрастная белая обводка под контурами",
  },
  {
    id: "draw_l2_after",
    cluster: "click_draw",
    module: "DrawUI L2 (после проверки)",
    title: "9. DrawUI L2: единый «Разбор ответа» без спойлера и нижних дублей",
    file: "vg_w3b_draw_l2_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "draw_ui:student:finding_1",
      "draw_ui:student:finding_3",
      "draw_ui:student:finding_5",
      "draw_ui:visual_critic:finding_2",
      "draw_ui:visual_critic:finding_5",
      "draw_ui:visual_critic:finding_6",
    ],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js", "tests/visual_gate/audit_wave3b_screens.mjs"],
    beforeSummary:
      "В шапке стояло «(Draw L2)», под снимками дублировались два блока «Контур 1: Ядро», а в сайдбаре отсутствовало явное подтверждение верной подписи.",
    afterSummary:
      "Шапка «Строение растительной клетки», под снимками нет лишних списков, а в «Разборе ответа» выведена строка «Подпись верна: «Ядро»» рядом с покрытием 91.5%.",
    notes: [
      "ДО: проверка контура и проверка подписи были разорваны между правой колонкой и нижней частью обоих снимков.",
      "ПОСЛЕ: оценка контура и текстовой подписи объединена в одной карточке, что увеличило площадь обоих снимков.",
    ],
    beforeTagCaption: "Спойлер «(Draw L2)» в заголовке и повтор «Контур 1: Ядро» под схемами",
    afterTagCaption: "«Разбор ответа» с «Подпись верна: «Ядро»» и крупными снимками без дублей",
  },
  {
    id: "hier_tree_l1_before",
    cluster: "hierarchy",
    module: "SequenceUI Дерево (до проверки)",
    title: "10. SequenceUI Дерево: плоский пул без скрытия 6 карточек и прочерк в пустых слотах",
    file: "vg_w3b_hier_tree_l1_before_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["sequence_hierarchy_core:student:finding_4"],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "tests/sequenceui_hierarchy.test.mjs"],
    beforeSummary:
      "При 6 карточках справа показывались вкладки ярусов 1 | 2 | 3 и виден был только 1 элемент; во всех пустых узлах 6 раз повторялось слово «Пусто».",
    afterSummary:
      "Порог группировки пула поднят до >= 7 карточек или >= 5 уровней: видны сразу все 6 элементов списком, а вместо «Пусто» стоит лаконичный прочерк.",
    notes: [
      "ДО: переключение вкладок на простом дереве из 6 карточек скрывало 5 элементов из поля зрения; 6 заглушек «Пусто» создавали визуальный шум.",
      "ПОСЛЕ: shouldGroupHierarchyPool() не дробит малые деревья, а нейтральный прочерк делает структуру пустых узлов чище.",
    ],
    beforeTagCaption: "Скрытые под вкладками 5 из 6 карточек и 6 надписей «Пусто»",
    afterTagCaption: "Открытый список из 6 карточек в сайдбаре и чистый прочерк вместо «Пусто»",
  },
  {
    id: "hier_tree_l1_after",
    cluster: "hierarchy",
    module: "SequenceUI Дерево (после проверки)",
    title: "11. SequenceUI Дерево (разбор): смягчённый заголовок и статус «Верно: 4 из 6»",
    file: "vg_w3b_hier_tree_l1_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_core:student:finding_5",
      "sequence_hierarchy_core:visual_critic:finding_5",
    ],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "frontend/S1/task-renderer.js"],
    beforeSummary:
      "В режиме разбора формулировка «Соберите иерархическую схему…» оставалась такой же жирной и контрастной, как на шаге решения, а футер показывал красный «Неверно».",
    afterSummary:
      "Вес и цвет заголовка задания при разборе смягчены (font-medium text-ink/80), переключён статус футера на янтарный «Верно: 4 из 6» с возвратом задания через пару шагов.",
    notes: [
      "ДО: на экране анализа императив «Соберите…» конкурировал с карточками исправления 3.2 и 3.3, а 4/6 верных шагов не отличались от 0/6.",
      "ПОСЛЕ: взгляд сразу идёт на разбор ошибок в слотах, а футер честно фиксирует 4 верных шага из 6.",
    ],
    beforeTagCaption: "Жирный императив «Соберите…» в разборе и бинарный красный бейдж",
    afterTagCaption: "Спокойный контекст вопроса и янтарный статус «Верно: 4 из 6» с повтором",
  },
  {
    id: "hier_table_before",
    cluster: "hierarchy",
    module: "SequenceUI Таблица (до проверки)",
    title: "12. SequenceUI Таблица: чистые колонки «Митоз / Мейоз» без «I Кол.» и вертикальных связей",
    file: "vg_w3b_hier_table_before_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_core:student:finding_2",
      "sequence_hierarchy_core:student:finding_4",
      "sequence_hierarchy_core:student:finding_6",
      "sequence_hierarchy_core:visual_critic:finding_3",
    ],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "tests/sequenceui_hierarchy.test.mjs"],
    beforeSummary:
      "Над колонками стояли пунктирные рамки с «I Кол. / II Кол.», ячейки тянулись вертикальными линиями, в каждой ячейке повторялись «• I • Митоз / • II • Мейоз» и заглушка «Пусто».",
    afterSummary:
      "Убраны сокращения «I Кол. / II Кол.», пунктирные колоночные боксы, соединительные линии, дубли тегов в ячейках 1.1–3.2 и лишние вкладки ярусов в пуле из 6 карточек; пустые слоты заменены на нейтральный прочерк.",
    notes: [
      "ДО: сравнительная таблица имитировала дерево со связями и смешивала римские колонки с арабскими строками.",
      "ПОСЛЕ: isPureComparisonTable отключает стебли, оставляя чистую матрицу «Митоз / Мейоз», а shouldGroupHierarchyPool удерживает плоский пул из 6 карточек наравне с режимом дерева.",
    ],
    beforeTagCaption: "«I Кол. / II Кол.», дубли тегов в 6 ячейках, пунктирные блоки и «Пусто»",
    afterTagCaption: "Чистые плашки «Митоз / Мейоз», плоский пул 6 карточек и прочерк в слотах",
  },
  {
    id: "hier_table_after",
    cluster: "hierarchy",
    module: "SequenceUI Таблица (после проверки)",
    title: "13. SequenceUI Таблица (разбор): удаление «• I • Митоз», чистый разбор и «Верно: 4 из 6»",
    file: "vg_w3b_hier_table_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_core:student:finding_3",
      "sequence_hierarchy_core:student:finding_4",
      "sequence_hierarchy_core:student:finding_6",
      "sequence_hierarchy_core:visual_critic:finding_4",
      "sequence_hierarchy_core:visual_critic:finding_5",
    ],
    codeFiles: [
      "frontend/SequenceUI/SequenceUI.web.js",
      "frontend/S1/task-renderer.js",
      "tests/sequenceui_hierarchy.test.mjs",
    ],
    beforeSummary:
      "В каждой карточке повторялся тег столбца, ошибочные ответы в 3.1 и 3.2 были зачёркнуты (line-through), сверху висели пунктирные колонки и связи, внизу стоял красный бейдж «Неверно».",
    afterSummary:
      "Колонки «Митоз» и «Мейоз» без лишних префиксов и связей, зачёркивание текста в 3.1–3.2 снято, заголовок смягчён, в футере «Верно: 4 из 6» с возвратом на закрепление.",
    notes: [
      "ДО: перечёркивание мелкого текста («Кроссинговер в профазе I») снижало читаемость ошибки, а «• I •» повторялось в 6 узлах.",
      "ПОСЛЕ: ошибочный выбор читается свободно рядом с зелёным эталоном без двойных пунктирных боксов.",
    ],
    beforeTagCaption: "Повтор «• I • Митоз», зачёркнутый красный текст в 3.1–3.2 и красный «Неверно»",
    afterTagCaption: "Чистая матрица 3×2 без зачёркиваний и янтарный статус «Верно: 4 из 6»",
  },
  {
    id: "hier_l2_before",
    cluster: "hierarchy",
    module: "SequenceUI Дерево L2 (до проверки)",
    title: "14. SequenceUI L2: скрытие пустого пула, перенос в полях ярусов и меньше рамок",
    file: "vg_w3b_hier_l2_before_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["sequence_hierarchy_advanced:visual_critic:finding_5"],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "tests/sequenceui_hierarchy.test.mjs"],
    beforeSummary:
      "На 1280×720 в L2 однострочные поля ярусов обрезали длинные названия («Исполнительное зве»), а при 0 оставшихся карточек справа висела пустая панель «Доступные элементы 0».",
    afterSummary:
      "Уменьшена визуальная вложенность в карточках, при 0 оставшихся карточек пустой сайдбар пула скрывается полностью, а поля ярусов переведены на автоподстраиваемый многострочный textarea без горизонтальной обрезки.",
    notes: [
      "ДО: 4–5 вложенных границ перегружали сетку, однострочный input резал текст на 172px, а пустая боковая колонка занимала четверть ширины.",
      "ПОСЛЕ: скрытие пустого сайдбара освобождает всю ширину холста, а «Восприятие раздражения» и «Исполнительное звено» переносятся на две строки целиком.",
    ],
    beforeTagCaption: "Пустой сайдбар пула, обрезка слов в <input> и многослойные рамки",
    afterTagCaption: "Полная ширина без пустого сайдбара и многострочные textarea ярусов",
  },
  {
    id: "hier_l2_after",
    cluster: "hierarchy",
    module: "SequenceUI Дерево L2 (после проверки)",
    title: "15. SequenceUI L2 (разбор): ровный перенос «Эталон:», «Следующее» и статичный текст ярусов",
    file: "vg_w3b_hier_l2_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_advanced:visual_critic:finding_5",
      "sequence_hierarchy_advanced:wildcard:finding_3",
    ],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "tests/sequenceui_hierarchy.test.mjs"],
    beforeSummary:
      "После проверки левые названия ярусов («Восприятие раздраж», «Тормозной центр», «Исполнительное зве») резались внутри заблокированных пунктирных <input>-полей, а текст эталона съезжал узким столбцом вправо от префикса.",
    afterSummary:
      "В режиме разбора подписи ярусов рендерятся как статичный переносимый текст без обрезки, строка «Эталон: Проведение к центру» переносится с левого края в общем потоке, а кнопка футера при активном повторе показывает «Следующее».",
    notes: [
      "ДО: неактивные input обрезали длинные формулировки на экране разбора, а трёхэлементный flex сдвигал многострочный эталон в узкий правый столбик.",
      "ПОСЛЕ: двухэлементный flex [иконка + строчный блок] выравнивает перенос под «Эталон:», а футер согласован с возвратом задания.",
    ],
    beforeTagCaption: "Обрезанные в <input> фразы и сдвинутый вправо столбик «Эталон:»",
    afterTagCaption: "Полный перенос ярусов 1–3, ровный «Эталон:» и кнопка «Следующее»",
  },
  {
    id: "hier_l3_after",
    cluster: "hierarchy",
    module: "SequenceUI Дерево L3 (разбор)",
    title: "16. SequenceUI L3 (разбор): «Ваш ответ», ровный «Эталон:» и «Верно: 3 из 4»",
    file: "vg_w3b_hier_l3_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_advanced:visual_critic:finding_5",
      "sequence_hierarchy_advanced:wildcard:finding_3",
    ],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "frontend/S1/task-renderer.js", "frontend/assets/locales/{ru,en,uk}.json"],
    beforeSummary:
      "В узлах 1.1–3.1 текст сидел во внутренней капсуле в рамке, слепой текстовый ввод ошибочно подписывался «Ваш выбор», сдвинутый «Эталон:» уходил узким столбцом вправо, а футер показывал «Неверно» и «К результатам».",
    afterSummary:
      "Лишняя внутренняя обводка одиночных узлов снята, в карточке ошибки 2.2 подпись заменена на честную «Ваш ответ» с ровным переносом «Эталон: Вставочный нейрон спинного мозга», внизу жёлтый «Верно: 3 из 4» и «Следующее».",
    notes: [
      "ДО: двойной контур нарушал Анти-Матрёшку, а «Ваш выбор» и узкий сдвиг эталона путали пользователя на слепом вводе (L3).",
      "ПОСЛЕ: ключ seq.diff_user_answer и общий inline-блок эталона привели разбор L3 в соответствие с текстовой модальностью ввода.",
    ],
    beforeTagCaption: "Двойная рамка узла, «Ваш выбор», сдвиг «Эталон:» и красный «Неверно»",
    afterTagCaption: "Единая рамка узла, «Ваш ответ», ровный «Эталон:» и «Верно: 3 из 4»",
  },
  {
    id: "hier_multislot_before",
    cluster: "hierarchy",
    module: "SequenceUI Мультислот (до проверки)",
    title: "17. SequenceUI Мультислот: масштаб 92%, удаление «I Кол. / Группа I» и пустые слоты с прочерком",
    file: "vg_w3b_hier_multislot_before_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_core:student:finding_2",
      "sequence_hierarchy_core:student:finding_4",
      "sequence_hierarchy_advanced:visual_critic:finding_4",
      "sequence_hierarchy_advanced:wildcard:finding_4",
    ],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "tests/sequenceui_hierarchy.test.mjs"],
    beforeSummary:
      "Сверху над 1-м уровнем торчали две пунктирные коробки «I Кол. Группа I / II Кол. Группа II», сокращавшие масштаб до 82%; слоты 2.1 и 2.2 и 3.1 заполнялись повторами слова «Пусто».",
    afterSummary:
      "Синтетические шапки «I Кол. Группа I / II Кол. Группа II» скрыты, авто-масштаб вырос с 82% до 92%, 7 повторяющихся заглушек «Пусто» заменены на нейтральный прочерк.",
    notes: [
      "ДО: пустые пунктирные заголовки групп без author column_title занимали полезную высоту и мешали вмещению нижнего 3-го уровня.",
      "ПОСЛЕ: hasColumnHeaders показывает колоночный ряд только при явных названиях от автора, освобождая экран для всех 3 ярусов.",
    ],
    beforeTagCaption: "Синтетические блоки «I Кол. Группа I / II» (82%) и 7 слов «Пусто»",
    afterTagCaption: "Чистая 3-уровневая сетка (92%) без лишних шапок и прочерк в слотах",
  },
  {
    id: "hier_multislot_after",
    cluster: "hierarchy",
    module: "SequenceUI Мультислот (после проверки)",
    title: "18. SequenceUI Мультислот (разбор): масштаб 83%, без зачёркивания и «Верно: 7 из 9»",
    file: "vg_w3b_hier_multislot_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_core:student:finding_3",
      "sequence_hierarchy_core:visual_critic:finding_4",
      "sequence_hierarchy_core:visual_critic:finding_5",
      "sequence_hierarchy_advanced:visual_critic:finding_4",
      "sequence_hierarchy_advanced:wildcard:finding_4",
    ],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "frontend/S1/task-renderer.js"],
    beforeSummary:
      "Ненужные шапки «I Кол. Группа I / II Кол. Группа II» сжимали разбор до 68%; слово «Лизосома» в 2.1 перечёркивалось красной чертой; внизу горел красный «Неверно».",
    afterSummary:
      "Без верхних шапок схема развёрнута до 83%; в 2.1 «✕ Лизосома» читается без зачёркивания, заголовок смягчён, в футере жёлтый статус «Верно: 7 из 9» и подсказка повтора.",
    notes: [
      "ДО: 7 из 9 правильно распределённых органелл/процессов выглядели как полный провал и теряли масштаб из-за лишних заголовков групп.",
      "ПОСЛЕ: слоты в 2.1 и 2.2 крупнее (+15% зума), ошибка и пропуск оформлены как единые карточки внутри блоков.",
    ],
    beforeTagCaption: "Шапки «I Кол. / II Кол.» (68%), зачёркнутая «Лизосома» и «Неверно»",
    afterTagCaption: "Масштаб 83%, читаемый текст ошибок без line-through и «Верно: 7 из 9»",
  },
  {
    id: "open_answer_after",
    cluster: "open_answer",
    module: "OpenAnswerUI (одиночный разбор)",
    title: "19. OpenAnswerUI: легенда подсветки, чистый чип «АТФ» без иконки и «Частично верно»",
    file: "vg_open_answer_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "open_answer_variants:student:finding_2",
      "open_answer_variants:student:finding_3",
      "open_answer_variants:student:finding_7",
      "open_answer_variants:visual_critic:finding_2",
      "open_answer_variants:visual_critic:finding_3",
    ],
    codeFiles: [
      "desktop-app/services/task_evaluator_service.py",
      "frontend/OpenAnswerUI/OpenAnswerUI.web.js",
      "frontend/S1/task-renderer.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "Подсветка «энергию света» в красной рамке шла без пояснения; отсутствующее слово выводилось во множественном числе как «× атф» в нижнем регистре; футер показывал красный «Неверно».",
    afterSummary:
      "Добавлена легенда «Засчитанные фрагменты выделены зелёным», единственное число «В ответе отсутствует необходимое ключевое понятие», лаконичный чип «АТФ» без лишних значков, янтарный «Частично верно» и «Следующее».",
    notes: [
      "ДО: крестик «×» в чипе напоминал кнопку удаления, а «атф» в нижнем регистре выглядело как ошибка.",
      "ПОСЛЕ: сохранён авторский регистр «АТФ», с чипов .oa-kw-chip-missing убраны иконки (+ / ×), чтобы не дублировать статусный маркер и не создавать ложный вид кнопки.",
    ],
    beforeTagCaption: "Без легенды, множественное число с «× атф» и красный «Неверно»",
    afterTagCaption: "Зелёная легенда, чистый чип «АТФ» без плюса и статус «Частично верно»",
  },
  {
    id: "oa_multi_sim_after",
    cluster: "open_answer",
    module: "OpenAnswerUI Multi-Simultaneous",
    title: "20. OpenAnswerUI (2 вопроса сразу): плотный непрозрачный футер, легенда и чистые чипы",
    file: "vg_oa_multi_sim_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "open_answer_variants:student:finding_2",
      "open_answer_variants:student:finding_7",
      "open_answer_variants:visual_critic:finding_2",
    ],
    codeFiles: [
      "frontend/OpenAnswerUI/OpenAnswerUI.web.js",
      "frontend/S1/index.html",
      "frontend/S1/task-renderer.js",
    ],
    beforeSummary:
      "В Вопросе 1 слова «первой» и «37» подсвечивались зелёным без легенды, в Вопросе 2 чипы несли значок «×», а нижний липкий футер пропускал сквозь себя зелёный блок эталона.",
    afterSummary:
      "В Вопросе 1 появилась легенда зелёных фрагментов, в Вопросе 2 выведены чистые текстовые чипы «денатурация» и «белка» без иконок, а липкий футер получил сплошной непрозрачный фон surface-1 и кнопку «Следующее».",
    notes: [
      "ДО: класс bg-surface-1/95 поверх hex-переменной оставлял липкий футер прозрачным, а иконки в чипах создавали визуальный шум.",
      "ПОСЛЕ: сплошной var(--color-surface-1) полностью перекрывает прокручиваемые карточки снизу, а чипы читаются без ложной интерактивности.",
    ],
    beforeTagCaption: "Без легенды, чипы с «×» и просвечивающий нижний футер",
    afterTagCaption: "Непрозрачный футер surface-1, легенда и чистые чипы «денатурация / белка»",
  },
  {
    id: "oa_multi_seq_step1_checked_after",
    cluster: "open_answer",
    module: "OpenAnswerUI Multi-Sequential (Шаг 1)",
    title: "21. OpenAnswerUI (пошаговый разбор): пояснение зелёного фрагмента «из клетки»",
    file: "vg_oa_multi_seq_step1_checked_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: [
      "open_answer_variants:student:finding_2",
      "open_answer_variants:student:finding_7",
    ],
    codeFiles: ["frontend/OpenAnswerUI/OpenAnswerUI.web.js"],
    beforeSummary:
      "На первом проверенном шаге фрагмент «из клетки» выделялся зелёной плашкой внутри зелёной рамки без подписи, что это именно засчитанный ключ.",
    afterSummary:
      "Под полем ответа добавлена компактная строка «Засчитанные фрагменты выделены зелёным» на том же месте, что и в одновременном/одиночном режимах.",
    notes: [
      "ДО: на пошаговом экране правило подсветки оставалось недосказанным до второго шага.",
      "ПОСЛЕ: единая легенда .oa-found-legend появляется во всех трёх режимах OpenAnswerUI.",
    ],
    beforeTagCaption: "Выделение «из клетки» внутри поля без поясняющей подписи",
    afterTagCaption: "Строка «Засчитанные фрагменты выделены зелёным» над «Ответ принят»",
  },
  {
    id: "test_l2_after",
    cluster: "test_ui",
    module: "TestUI L2 (ответ с опечаткой)",
    title: "22. TestUI L2: двухцветный бейдж «Верно | опечатка», снятие дубля и статус «1 из 2»",
    file: "vg_test_l2_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["test_ui_variants:student:finding_4", "test_ui_variants:wildcard:finding_5"],
    codeFiles: [
      "frontend/TestUI/TestUI.question.js",
      "frontend/TestUI/TestUI.sidebar.js",
      "frontend/S1/task-renderer.js",
    ],
    beforeSummary:
      "При опечатке («Митаз» вместо «Митоз») экран выводил сплошной зелёный бейдж «Верно (опечатка)», затем жёлтый баннер-дубль, яркое синее кольцо на плитке 1 и красный статус «Тест: 1 из 2 верно».",
    afterSummary:
      "Повторный жёлтый баннер снят, а бейдж #l2-status-badge разделён на зелёный сегмент «Верно» и янтарный сегмент «опечатка» в перекличку с подсветкой буквы «о» в «Митоз»; внизу янтарный «Тест: 1 из 2 верно» и «Следующее».",
    notes: [
      "ДО: сплошной зелёный бейдж маскировал оговорку про опечатку при беглом просмотре, а второй жёлтый баннер отжимал эталон вниз.",
      "ПОСЛЕ: двухцветная сегментированная пилюля сразу сигнализирует и зачёт ответа, и наличие неточности без лишнего баннера и без вложенных рамок.",
    ],
    beforeTagCaption: "Сплошной зелёный бейдж + жёлтый баннер и красный «Тест: 1 из 2 верно»",
    afterTagCaption: "Двухцветный бейдж «Верно | опечатка», нейтральное кольцо 1 и повтор",
  },
  {
    id: "test_l2_rival_after",
    cluster: "test_ui",
    module: "TestUI L2 (неверный термин-конкурент)",
    title: "23. TestUI L2 (конкурент): единый блок эталона, нейтральный фокус 2 и повтор",
    file: "vg_test_l2_rival_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["test_ui_variants:student:finding_4", "test_ui_variants:wildcard:finding_5"],
    codeFiles: [
      "frontend/TestUI/TestUI.question.js",
      "frontend/TestUI/TestUI.sidebar.js",
      "frontend/S1/task-renderer.js",
      "desktop-app/services/task_evaluator_service.py",
    ],
    beforeSummary:
      "На 2-м вопросе при ошибке («Митоз» вместо «Мейоз») активная плитка 2 справа была обведена синим акцентом, а внизу горел красный бейдж «Тест: 1 из 2 верно».",
    afterSummary:
      "Кольцо текущей плитки 2 переведено на нейтральный серый контур, в футере выводится янтарный статус «Тест: 1 из 2 верно» с напоминанием о закреплении через пару шагов.",
    notes: [
      "ДО: синее кольцо поверх красной рамки ошибки смешивало две разные роли цвета.",
      "ПОСЛЕ: на бэкенде усилена защита конкурирующих терминов (L2) и двухпроходный поиск ключевых слов в text_tolerance.py без ложной перекодировки.",
    ],
    beforeTagCaption: "Синее фокус-кольцо поверх красной плитки 2 и красный футер",
    afterTagCaption: "Нейтральный фокус-контур на 2 и янтарный бейдж с сигналом повтора",
  },
  {
    id: "test_l1_after",
    cluster: "test_ui",
    module: "TestUI L1 (выбор варианта)",
    title: "24. TestUI L1: янтарный частичный вердикт «Тест: 2 из 3 верно» и возврат задания",
    file: "vg_test_l1_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["test_ui_variants:wildcard:finding_5"],
    codeFiles: ["frontend/S1/task-renderer.js", "frontend/TestUI/TestUI.sidebar.js"],
    beforeSummary:
      "При 2 правильных ответах из 3 нижняя пилюля была окрашена в красный цвет ошибки наравне с нулевым результатом, без сигнала о возврате в итерацию.",
    afterSummary:
      "При частичном выполнении теста пилюля окрашена в янтарный цвет «Тест: 2 из 3 верно» с текстом возврата задания, а активное кольцо плитки 1 стало сдержанно-серым.",
    notes: [
      "ДО: красная пилюля внизу дублировала ошибку текущего вопроса 1 вместо отражения итога всего теста (2/3).",
      "ПОСЛЕ: частичный успех в S1 унифицирован через янтарную роль (Test, ImageLabel, Sequence, OpenAnswer).",
    ],
    beforeTagCaption: "Красная пилюля «Тест: 2 из 3 верно» и синее кольцо на плитке 1",
    afterTagCaption: "Янтарный статус частичного успеха и нейтральный контур активного номера",
  },
  {
    id: "mistakes_errors_after",
    cluster: "mistakes",
    module: "MistakesUI (исправление ошибок)",
    title: "25. MistakesUI (ошибки в тексте): наглядная легенда с образцами и защита перефразированного эталона",
    file: "vg_mistakes_errors_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["mistakes_ui_control:visual_critic:finding_1", "mistakes_ui_control:visual_critic:finding_4"],
    codeFiles: [
      "frontend/MistakesUI/MistakesUI.web.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "Ложная отметка верного слова «При» выделялась розово-красным пунктиром без объяснения; кнопка «Показать верный текст» на коротком экране с промахом не отображалась.",
    afterSummary:
      "Слово «При» выделено янтарным пунктиром, а легенда сверху показывает живые мини-образцы («неверно / верно» и янтарное «слово: Вы отметили верное слово (ошибки нет)»); при перефразированном эталоне inline-зачёркивание безопасно уступает место полному блоку «Верная формулировка».",
    notes: [
      "ДО: мелкие квадратики и техжаргон «Лишний клик» не объясняли смысл янтарного «При», а при не-1-в-1 эталоне автодифф мог вставить чужую фразу в середину строки.",
      "ПОСЛЕ: изоморфные образцы в легенде читаются мгновенно, а extractSpanReplacement делает inline-подстановку только при строгом совпадении контекстных якорей.",
    ],
    beforeTagCaption: "Красный пунктир «При» без легенды и без кнопки эталонного текста",
    afterTagCaption: "Наглядные образцы легенды для «При» и кнопка «Показать верный текст»",
  },
  {
    id: "mistakes_choice_after",
    cluster: "mistakes",
    module: "MistakesUI (выбор утверждения)",
    title: "26. MistakesUI (text_choice): «Разбор утверждений», мягкие статусы и спокойный Вариант В",
    file: "vg_mistakes_choice_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["mistakes_ui_control:visual_critic:finding_2", "mistakes_ui_control:visual_critic:finding_3"],
    codeFiles: [
      "frontend/MistakesUI/MistakesUI.web.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "Заголовок требовал действия «Выберите утверждение без биологической ошибки»; в карточках А и Б/В горели плотные залитые пилюли «Верно» и «Неверно», невыбранный Вариант В был обведён красным как выбранный.",
    afterSummary:
      "Заголовок изменён на «Разбор утверждений», пилюли смягчены к пастельным тонам, невыбранный Вариант В переведён в нейтрально-серый вид (.is-unselected), бейдж «Ваш выбор» усилен цветом индиго.",
    notes: [
      "ДО: 3 разных оттенка красного (два сплошных бейджа и розовая пилюля внизу) перегружали экран при одном неверном выборе Б.",
      "ПОСЛЕ: внимание фокусируется только на правильном Варианте А (зелёный) и выборе ученика Б (красная рамка + «Ваш выбор»), при сохранении DOM-классов совместимости.",
    ],
    beforeTagCaption: "Императивный заголовок, залитые пилюли «Верно/Неверно» и красный Вариант В",
    afterTagCaption: "«Разбор утверждений», мягкие бейджи, серый невыбранный Вариант В и индиго «Ваш выбор»",
  },
  {
    id: "mistakes_long_after",
    cluster: "mistakes",
    module: "MistakesUI (многоабзацный текст, 100%)",
    title: "27. MistakesUI (многоабзацный, верно): «Показать верный текст» в topBar и легенда «Найдено и исправлено»",
    file: "vg_mistakes_long_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["mistakes_ui_control:visual_critic:finding_1", "mistakes_ui_control:visual_critic:finding_4"],
    codeFiles: ["frontend/MistakesUI/MistakesUI.web.js"],
    beforeSummary:
      "Кнопка «Показать верный текст» лежала под последним абзацем даже на полностью верном 3-абзацном разборе ([38] -> [2]), а под шапкой отсутствовало пояснение зелёного бейджа «2».",
    afterSummary:
      "Под шапкой «Разбор текста» появилась строка легенды «Найдено и исправлено», кнопка «Показать верный текст» перенесена в правый угол topBar и убрана из-под текста.",
    notes: [
      "ДО: кнопка внизу оттягивала отступ перед футером там, где верное исправление [38] -> [2] уже видно.",
      "ПОСЛЕ: в topBar управление верным текстом занимает 0 дополнительной вертикали и доступно с первого взгляда.",
    ],
    beforeTagCaption: "Кнопка «Показать верный текст» под абзацем при очевидном [38] -> [2]",
    afterTagCaption: "Компактная кнопка в topBar и строка «Найдено и исправлено» сверху",
  },
  {
    id: "mistakes_huge_after",
    cluster: "mistakes",
    module: "MistakesUI (сверхдлинный текст)",
    title: "28. MistakesUI (24 абзаца): снятие дублирующей кнопки внизу длинного полотна",
    file: "vg_mistakes_huge_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["mistakes_ui_control:visual_critic:finding_4"],
    codeFiles: ["frontend/MistakesUI/MistakesUI.web.js"],
    beforeSummary:
      "В самом низу прокручиваемого 24-абзацного разбора стояла отдельная кнопка «Показать верный текст» перед футером «Верно / К результатам →».",
    afterSummary:
      "Нижний блок под абзацем 24 очищен: управление просмотром эталонного текста закреплено наверху в topBar, не загромождая конец чтения.",
    notes: [
      "ДО: кнопка появлялась только после прокрутки всех 24 абзацев до конца.",
      "ПОСЛЕ: конец длинного текста завершается ровным разделителем и футером без лишних контролов.",
    ],
    beforeTagCaption: "Кнопка «Показать верный текст» в подвале длинного текста",
    afterTagCaption: "Чистое завершение длинного текста сразу к разделителю и футеру",
  },
  {
    id: "sequence_after",
    cluster: "sequence_classic",
    module: "SequenceUI Classic (разбор 1 уровня)",
    title: "29. SequenceUI Classic: исправление инверсии «Правильного порядка» и статус «Верно: 1 из 3»",
    file: "vg_sequence_after_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["sequence_classic_control:wildcard:finding_1", "sequence_classic_control:wildcard:finding_4"],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "frontend/S1/task-renderer.js"],
    beforeSummary:
      "В секции «Правильный порядок» шаги 1 и 3 заливались тёмно-синим акцентом с белыми цифрами на синем фоне (как главная кнопка), а совпадающий шаг 2 оставался блёклым; внизу горел красный «Неверно».",
    afterSummary:
      "В «Правильном порядке» отличающиеся шаги 1 и 3 переведены в спокойный голубой тон (bg-sky-50, border-sky-300), верный шаг 2 отмечен изумрудным номером; внизу янтарный «Верно: 1 из 3» с повтором.",
    notes: [
      "ДО: тёмный bg-primary в «Правильном порядке» создавал ложную кнопку-действие и инверсию акцента по сравнению с «Ваш ответ».",
      "ПОСЛЕ: синий цвет строго закреплён за единственным главным CTA («К результатам →»), а в разборе использованы семантические тона (зелёный / голубой / красный).",
    ],
    beforeTagCaption: "Тёмно-синий акцент в «Правильном порядке», серый бейдж 2 и красный «Неверно»",
    afterTagCaption: "Светло-голубые шаги 1 и 3, зелёный номер 2 и янтарный «Верно: 1 из 3»",
  },
  {
    id: "sequence2_before",
    cluster: "sequence_classic",
    module: "SequenceUI Classic (2 этапа)",
    title: "30. SequenceUI Classic (2 этапа): облегчение панелей и стрелка ↓ между этапами",
    file: "vg_sequence2_before_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["sequence_classic_control:wildcard:finding_3"],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js"],
    beforeSummary:
      "Два этапа «Подготовка» и «Выполнение» лежали внутри тяжёлых серых скруглённых прямоугольников, отделяясь друг от друга только внешним отступом.",
    afterSummary:
      "Серые подложки этапов заменены на чистые открытые панели без тяжёлого фона, а между шагами 1 и 2 поставлена центрированная стрелка направления ↓.",
    notes: [
      "ДО: глухие серые блоки этапов создавали лишнюю вложенность рамок и заливок внутри карточки задания.",
      "ПОСЛЕ: лёгкие секции и явная вертикальная стрелка ↓ показывают последовательность этапов без визуальной тяжести.",
    ],
    beforeTagCaption: "Два серых прямоугольника этапов без вертикальной стрелки",
    afterTagCaption: "Светлые открытые секции и центрированная стрелка потока ↓",
  },
  {
    id: "sequence3_before",
    cluster: "sequence_classic",
    module: "SequenceUI Classic (3 этапа)",
    title: "31. SequenceUI Classic (3 этапа): кнопки ↑↓ у заголовка, чистый подзаголовок и компактные ↓",
    file: "vg_sequence3_before_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["sequence_classic_control:wildcard:finding_3"],
    codeFiles: [
      "frontend/SequenceUI/SequenceUI.web.js",
      "frontend/assets/locales/{ru,en,uk}.json",
    ],
    beforeSummary:
      "В подсказке стоял технический маркер «(↑↓)», тяжёлые серые панели вытянуты на всю ширину с кнопками ↑|↓ в дальнем правом углу на значительном удалении от названий «Профаза / Метафаза».",
    afterSummary:
      "Кнопки ↑|↓ перенесены сразу к названию каждого этапа (Proximity), «(↑↓)» убран из подсказки, серый фон снят и добавлены компактные вертикальные стрелки ↓ при 0 переполнении на 720p.",
    notes: [
      "ДО: чтобы переставить «Метафазу», взгляд шёл от левого заголовка к правому краю карточки (~900px) через пустой серый заголовок.",
      "ПОСЛЕ: контрол ↑|↓ стоит вплотную справа от имени этапа, а компактная высота стрелки (-my-1.5 h-3.5) сохраняет запас снизу на 1280×720.",
    ],
    beforeTagCaption: "Подсказка с «(↑↓)», далёкие правые кнопки и тяжёлые серые блоки",
    afterTagCaption: "Близкие контролы ↑|↓ у названия этапа, чистый текст и стрелки ↓ без скролла",
  },
  {
    id: "sequence_bulky_before",
    cluster: "sequence_classic",
    module: "SequenceUI Classic (12 длинных шагов)",
    title: "32. SequenceUI Classic (12 длинных шагов): 2 широкие колонки без обрезки «...» на 720p",
    file: "vg_sequence_bulky_before_720.png",
    beforeSourceLabel: "ДО · после 4C-2",
    viewport: "1280×720",
    findingKeys: ["sequence_classic_control:wildcard:finding_3"],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "tests/sequenceui_hierarchy.test.mjs"],
    beforeSummary:
      "Два этапа лежали в плотных серых коробках без стрелки, а 12 длинных вариантов пула сжимались в 3 узкие колонки с обрезкой на line-clamp-3 («...»), не давая сравнить концовки фраз глазами.",
    afterSummary:
      "Этапы облегчены со стрелкой ↓, а при длинных вариантах пул перестраивается в 2 широкие колонки без line-clamp: на экране сразу видны 4 полных варианта и шапка 3-го ряда без многоточия и без размытия текста при сохранении высоты 720p.",
    notes: [
      "ДО: усечение line-clamp-3 в 3 колонках прятало смысловые отличия длинных шагов за всплывающим title.",
      "ПОСЛЕ: широкие двухколоночные карточки показывают весь текст шагов целиком, позволяя сравнивать варианты одновременно без наведения мыши.",
    ],
    beforeTagCaption: "Серые коробки этапов и обрезка 12 вариантов на «...» в 3 колонках",
    afterTagCaption: "Открытые этапы со стрелкой ↓ и полный текст вариантов в 2 колонки",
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

function validateReadOnlyImages() {
  for (const pair of PAIRS) {
    for (const [label, dir] of [
      ["wave4c3_before", BEFORE_DIR],
      ["wave4c3_after", AFTER_DIR],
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
  validateReadOnlyImages();

  const sensorsCurrent = readJson(path.join(AFTER_DIR, "sensors_report.json"), "sensors_report.json");
  const sensorsWave3b = readJson(path.join(AFTER_DIR, "wave3b_sensors.json"), "wave3b_sensors.json");
  const sensorsHier = readJson(
    path.join(AFTER_DIR, "wave3b_hierarchy_sensors.json"),
    "wave3b_hierarchy_sensors.json"
  );
  const criticReports = readJson(path.join(VG_DIR, "wave4b_critic_reports.json"), "wave4b_critic_reports.json");

  const findingIndex = buildCriticFindingIndex(criticReports);
  const targetedFindings = WAVE4C3_FINDING_KEYS.map((key) => {
    const entry = findingIndex.get(key);
    if (!entry) {
      throw new Error(`4C-3 finding key missing from wave4b_critic_reports.json: ${key}`);
    }
    return entry;
  });

  const coveredKeys = new Set(PAIRS.flatMap((p) => p.findingKeys));
  for (const k of WAVE4C3_FINDING_KEYS) {
    if (!coveredKeys.has(k)) {
      throw new Error(`4C-3 finding key not linked to any visual pair: ${k}`);
    }
  }

  const currentRunsCount = Number(sensorsCurrent?.summary?.totalRuns || 0);
  const currentFindingsCount = Number(sensorsCurrent?.summary?.totalFindings || 0);
  const wave3bRunsCount = Array.isArray(sensorsWave3b) ? sensorsWave3b.length : 0;
  const wave3bFindingsCount = Array.isArray(sensorsWave3b)
    ? sensorsWave3b.reduce((acc, row) => acc + (Array.isArray(row.findings) ? row.findings.length : 0), 0)
    : 0;
  const hierRunsCount = Array.isArray(sensorsHier) ? sensorsHier.length : 0;
  const hierFindingsCount = Array.isArray(sensorsHier)
    ? sensorsHier.reduce((acc, row) => acc + (Array.isArray(row.findings) ? row.findings.length : 0), 0)
    : 0;

  const totalSensorChecks = currentRunsCount + wave3bRunsCount + hierRunsCount;
  const totalSensorFindings = currentFindingsCount + wave3bFindingsCount + hierFindingsCount;
  const blockerFindingsCount = targetedFindings.filter((f) => String(f.severity).toLowerCase() === "blocker").length;
  const majorFindingsCount = targetedFindings.filter((f) => String(f.severity).toLowerCase() === "major").length;
  const minorFindingsCount = targetedFindings.filter((f) => String(f.severity).toLowerCase() === "minor").length;

  const clusterCounts = {};
  for (const c of CLUSTERS) {
    clusterCounts[c.id] = c.id === "all" ? PAIRS.length : PAIRS.filter((p) => p.cluster === c.id).length;
  }

  const filterButtonsHtml = CLUSTERS.map((c, idx) => {
    return `<button type="button" class="filter-btn${idx === 0 ? " is-active" : ""}" data-cluster-filter="${escapeHtml(c.id)}" aria-pressed="${idx === 0 ? "true" : "false"}">${escapeHtml(c.label)} <span class="filter-count">${clusterCounts[c.id]}</span></button>`;
  }).join("\n        ");

  const lightboxSlides = [];
  const pairCardsHtml = PAIRS.map((pair) => {
    const beforeSlideIdx = lightboxSlides.length;
    lightboxSlides.push({
      src: `./wave4c3_before/${pair.file}`,
      phase: "BEFORE",
      phaseLabel: pair.beforeSourceLabel,
      pairTitle: pair.title,
      caption: `${pair.title} (${pair.beforeSourceLabel}): ${pair.beforeTagCaption}`,
    });
    const afterSlideIdx = lightboxSlides.length;
    lightboxSlides.push({
      src: `./wave4c3_after/${pair.file}`,
      phase: "AFTER",
      phaseLabel: "ПОСЛЕ · Подфаза 4C-3",
      pairTitle: pair.title,
      caption: `${pair.title} (ПОСЛЕ · Подфаза 4C-3): ${pair.afterTagCaption}`,
    });

    const findingPills = pair.findingKeys
      .map((k) => {
        const f = findingIndex.get(k);
        return `<span class="finding-chip">${renderSeverityBadge(f?.severity || "")} <code>${escapeHtml(k)}</code></span>`;
      })
      .join("");

    const codePills = pair.codeFiles.map((cf) => `<code>${escapeHtml(cf)}</code>`).join(", ");

    return `
    <article class="pair-card" id="pair-${escapeHtml(pair.id)}" data-cluster="${escapeHtml(pair.cluster)}">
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
          <figcaption><span class="tag tag-before">${escapeHtml(pair.beforeSourceLabel)}</span> ${escapeHtml(pair.beforeTagCaption)}</figcaption>
          <button type="button" class="shot-btn" data-slide-index="${beforeSlideIdx}" aria-label="Увеличить скриншот ДО: ${escapeHtml(pair.title)}">
            <img src="./wave4c3_before/${escapeHtml(pair.file)}" alt="${escapeHtml(pair.title)} (${escapeHtml(pair.beforeSourceLabel)})" loading="lazy" />
          </button>
        </figure>
        <figure>
          <figcaption><span class="tag tag-after">ПОСЛЕ · Подфаза 4C-3</span> ${escapeHtml(pair.afterTagCaption)}</figcaption>
          <button type="button" class="shot-btn" data-slide-index="${afterSlideIdx}" aria-label="Увеличить скриншот ПОСЛЕ: ${escapeHtml(pair.title)}">
            <img src="./wave4c3_after/${escapeHtml(pair.file)}" alt="${escapeHtml(pair.title)} (ПОСЛЕ · Подфаза 4C-3)" loading="lazy" />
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
            <td><a href="#pair-${escapeHtml(pair.id)}"><strong>${escapeHtml(pair.module)}</strong></a><br/><span class="muted">${escapeHtml(pair.file)} &middot; ${escapeHtml(pair.beforeSourceLabel)}</span></td>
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
    "Варианты 1280×800 (включая *_800.png) прошли все автоматические DOM-сенсоры v2 с 0 замечаний, однако в галерее «ДО / ПОСЛЕ» приведены пары на 1280×720 без дублирования *_800.png.",
    "Из 73 пар в wave4c3_before/ и wave4c3_after/ экраны без изменений в фокусе 4C-3 и 4 экрана S3 (vg_w3b_s3_results_*.png, рефакторинг S3 перенесён в 4C-4) не выносились отдельными карточками в фокус-галерею из 32 пар.",
    "Все 72 проверяемых экрана в wave4c3_after/ прошли обновлённые DOM-сенсоры визуальной физики и согласованности с 0 замечаний (включая transparent_sticky_overlay и option_text_clamped), а независимые слепые прохождения от первого лица (delta_critic_reports.json и cold_walkthrough_5screens.json) покрыли все изменённые экраны; выявленные в ходе холодного прохождения наслоение футера OpenAnswerUI Multi на 720p, бинарный статус 1/2 вопросов и зажатость 12 вариантов SequenceUI Classic устранены на месте, а системные вопросы оболочки S1 (навигация вопросов TestUI, ширина шапки, ImageLabelUI сайдбар и S3) переданы в 4C-4.",
    "Тёмная тема (dark), тема light-b, экраны уже 1024px, локали en/uk в Playwright и живые интерактивные переходы (drag-and-drop, наведение на инспектор ClickUI/DrawUI, клик по «Показать верный текст» в MistakesUI) не проверялись в статичных снимках.",
    "Не вошло в 4C-3 и перенесено в 4C-4: экран результатов S3 (итоги и таймеры), плавающая шапка оболочки S1 (Итерация/Сложность, imagelabel_ui:visual_critic:finding_8, click_ui:visual_critic:finding_5), выравнивание подзаголовков шапки под ширину узких карточек в MistakesUI/OpenAnswerUI, расширение колонки 172px и оформление L2-полей без пунктира, а также оптимизация дублей в правой панели ImageLabelUI.",
    "Статус полного Pytest после финальных правок: целевой реран 6 модулей дал 150 passed (0 failed) поверх базового прогона non-integration (-m \"not integration\": 3310 passed, 4 старых падения в тесте терпимости и difficulty_manager были исправлены и вошли в 150 passed); отдельный файл tests/integration/test_load_all_tasks.py падает на исторических невалидных каталогах data/modules/p2vg_* от 2026-11-12 (вне рамок 4C-3).",
  ];

  const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ACTRA: Отчёт «ДО / ПОСЛЕ» по подфазе 4C-3</title>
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
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .filter-btn:hover { background: #e2e8f0; }
    .filter-btn.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }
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
        <h1>ACTRA: Визуальный отчёт «ДО / ПОСЛЕ» по подфазе 4C-3</h1>
        <p class="subtitle">
          5-ролевая цветовая семантика, единый разбор ошибок, чистый SNR, семиотика и очистка фикстур на
          <code>1280&times;720</code>: <code>ImageLabelUI</code>, <code>ClickUI</code> и <code>DrawUI</code>,
          <code>SequenceUI Hierarchy</code>, <code>OpenAnswerUI</code>, <code>TestUI</code>,
          <code>MistakesUI</code>, <code>SequenceUI Classic</code> и частичные вердикты S1 с возвратом на закрепление.
        </p>
      </div>
      <span class="verdict-pill">DOM-сенсоры: ${totalSensorChecks - totalSensorFindings} / ${totalSensorChecks} PASS</span>
    </header>

    <div class="summary-grid">
      <div class="stat-card">
        <div class="stat-label">Парных экранов ДО / ПОСЛЕ</div>
        <div class="stat-value">${PAIRS.length}</div>
        <div class="stat-note">64 PNG (1280&times;720) в <code>wave4c3_before/</code> и <code>wave4c3_after/</code> из 73 пар</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Замечаний волны 4Б (4C-3)</div>
        <div class="stat-value good">${targetedFindings.length}</div>
        <div class="stat-note">${blockerFindingsCount} Blocker &middot; ${majorFindingsCount} Major &middot; ${minorFindingsCount} Minor</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">DOM-сенсоры после 4C-3</div>
        <div class="stat-value good">${totalSensorChecks - totalSensorFindings} / ${totalSensorChecks} PASS</div>
        <div class="stat-note">${currentRunsCount} <code>current</code> + ${wave3bRunsCount} <code>wave3b</code> + ${hierRunsCount} <code>hierarchy</code> &rarr; ${totalSensorFindings} замечаний</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Регрессия кода 4C-3</div>
        <div class="stat-value good">Vitest + Pytest + CSS + i18n</div>
        <div class="stat-note">Vitest: 138/138 (1076 passed, 12 skipped) &middot; Pytest: 150 passed реран (3310 non-integration) &middot; CSS build OK &middot; i18n CI: 8701 ключ, 0 утечек</div>
      </div>
    </div>

    <section class="panel">
      <h2>Сводка ${PAIRS.length} сопоставимых экранов «ДО / ПОСЛЕ»</h2>
      <p class="lead">Клик по любой строке переносит к паре в галерее, а клик по скриншоту открывает полноэкранный просмотр с переключением <code>&larr;</code> / <code>&rarr;</code> (база «ДО» снята с итога 4C-2 в <code>wave4c3_before/</code>, итог «ПОСЛЕ» снят с финальной версии 4C-3 в <code>wave4c3_after/</code>).</p>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Модуль / PNG</th>
            <th>ДО</th>
            <th>ПОСЛЕ (Подфаза 4C-3)</th>
            <th>Ключи 4Б</th>
          </tr>
        </thead>
        <tbody>
          ${summaryTableRows}
        </tbody>
      </table>
    </section>

    <section class="panel">
      <h2>Реестр целевых замечаний волны 4Б, вошедших в 4C-3 (${targetedFindings.length})</h2>
      <p class="lead">Данные извлечены программно из <code>wave4b_critic_reports.json</code> без сокращения уровней критичности (${blockerFindingsCount} Blocker, ${majorFindingsCount} Major, ${minorFindingsCount} Minor).</p>
      <details class="accordion">
        <summary>Показать все ${targetedFindings.length} замечаний слепых критиков (Волна 4Б &rarr; Подфаза 4C-3)</summary>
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

    <div class="filter-bar" role="toolbar" aria-label="Фильтр карточек по UI-кластерам">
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
        btn.addEventListener("click", () => {
          applyClusterFilter(btn.dataset.clusterFilter || "all");
        });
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
        blockerFindingsCount,
        majorFindingsCount,
        minorFindingsCount,
        totalSensorChecks,
        totalSensorFindings,
      },
      null,
      2
    )
  );
}

main();
