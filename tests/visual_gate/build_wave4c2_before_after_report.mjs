import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const VG_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate");
const BEFORE_DIR = path.join(VG_DIR, "wave4c2_before");
const AFTER_DIR = path.join(VG_DIR, "wave4c2_after");
const WAVE4C1_AFTER_DIR = path.join(VG_DIR, "wave4c1_after");
const OUTPUT_HTML = path.join(VG_DIR, "wave4c2_before_after.html");

const WAVE4C2_FINDING_KEYS = [
  "imagelabel_ui:student:finding_1",
  "imagelabel_ui:student:finding_2",
  "imagelabel_ui:student:finding_5",
  "imagelabel_ui:visual_critic:finding_1",
  "imagelabel_ui:visual_critic:finding_2",
  "imagelabel_ui:visual_critic:finding_6",
  "click_ui:student:finding_4",
  "click_ui:student:finding_5",
  "click_ui:visual_critic:finding_3",
  "draw_ui:student:finding_2",
  "draw_ui:student:finding_4",
  "draw_ui:visual_critic:finding_3",
  "sequence_hierarchy_core:student:finding_1",
  "sequence_hierarchy_core:visual_critic:finding_1",
  "sequence_hierarchy_advanced:visual_critic:finding_1",
  "sequence_hierarchy_advanced:visual_critic:finding_2",
  "sequence_hierarchy_advanced:visual_critic:finding_3",
  "sequence_hierarchy_advanced:visual_critic:finding_7",
  "sequence_hierarchy_advanced:wildcard:finding_1",
  "sequence_hierarchy_advanced:wildcard:finding_2",
  "sequence_hierarchy_advanced:wildcard:finding_5",
  "open_answer_variants:student:finding_1",
  "open_answer_variants:student:finding_6",
  "open_answer_variants:visual_critic:finding_1",
  "test_ui_variants:student:finding_3",
  "test_ui_variants:wildcard:finding_3",
  "test_ui_variants:wildcard:finding_4",
  "sequence_classic_control:wildcard:finding_5",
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
  { id: "test_img", label: "TestUI (схемы)" },
  { id: "sequence_classic", label: "SequenceUI Classic" },
];

const PAIRS = [
  {
    id: "imagelabel_l1_before",
    cluster: "imagelabel",
    module: "ImageLabelUI L1 (до проверки)",
    title: "1. ImageLabelUI L1 — освобождение рисунка органелл от непрозрачных «?»-заглушек и выносные линии",
    file: "vg_w3b_imagelabel_l1_before_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: ["imagelabel_ui:student:finding_1", "imagelabel_ui:visual_critic:finding_1"],
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
      "tests/visual_gate/audit_wave3b_screens.mjs",
    ],
    beforeSummary:
      "В центре клетки был виден лишь голубой овал, а 3 крупные белые плашки «?» стояли поверх фона/органелл без выносных линий; сайдбар имел ширину 320px без счётчика пула.",
    afterSummary:
      "Органеллы чётко видны в центре клетки и соединены выносными линиями с внешними слотами «?»; сайдбар сужен до 288px, добавлен счётчик «3» в шапке пула.",
    notes: [
      "ДО: непрозрачные плашки «?» перекрывали графику фикстуры, а панель «Доступные элементы» (320px) без счётчика занимала лишнюю ширину холста.",
      "ПОСЛЕ: фикстуры audit_wave3b_screens.mjs переведены на выносные линии к внешним белым слотам (сама непрозрачность #ffffff в коде сохранена для маскирования реальных учебников); правая колонка сужена до w-[288px] и получила #labels-pool-count.",
    ],
    beforeTagCaption: "Белые плашки «?» на пустом фоне скрывали органеллы, панель 320px без счётчика",
    afterTagCaption: "Органеллы открыты с выносными линиями к слотам «?», сайдбар 288px со счётчиком «3»",
  },
  {
    id: "imagelabel_l1_after",
    cluster: "imagelabel",
    module: "ImageLabelUI L1 (после проверки)",
    title: "2. ImageLabelUI L1 — внутренние угловые значки ✓/✕ без наезда на контур органелл",
    file: "vg_w3b_imagelabel_l1_after_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: [
      "imagelabel_ui:visual_critic:finding_1",
      "imagelabel_ui:student:finding_5",
      "imagelabel_ui:visual_critic:finding_6",
    ],
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
      "tests/visual_gate/audit_wave3b_screens.mjs",
    ],
    beforeSummary:
      "Выносной круглый бейдж статуса справа от нижней левой карточки наезжал на голубой овал в центре, а сами залитые блоки скрывали органеллы.",
    afterSummary:
      "Круглые значки ✓/✕ перенесены внутрь правого верхнего угла каждой плашки (attachZoneCornerBadge) с правым внутренним отступом текста, оставляя схему и линии чистыми.",
    notes: [
      "ДО: бейдж (top: -8px; left: calc(100% + 6px)) конфликтовал с центральной графикой схемы.",
      "ПОСЛЕ: значок 20×20px якорится внутри карточки (top: 3px; right: 3px) при достаточном размере зоны; наезд на центральную клетку полностью устранён.",
    ],
    beforeTagCaption: "Выносной кружок на границе карточки цеплял контур органеллы",
    afterTagCaption: "Значки ✓/✕ внутри правого верхнего угла плашек, органеллы не перекрыты",
  },
  {
    id: "imagelabel_l1_dense_before",
    cluster: "imagelabel",
    module: "ImageLabelUI L1 (плотная 10 зон)",
    title: "3. ImageLabelUI (10 зон) — видимый скролл, градиент, счётчик «10» и «Ещё 3 ниже»",
    file: "vg_w3b_imagelabel_l1_dense_before_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: [
      "imagelabel_ui:student:finding_1",
      "imagelabel_ui:student:finding_2",
      "imagelabel_ui:visual_critic:finding_1",
      "imagelabel_ui:visual_critic:finding_2",
    ],
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
      "frontend/assets/locales/{ru,en,uk}.json",
      "tests/visual_gate/audit_wave3b_screens.mjs",
    ],
    beforeSummary:
      "Белые квадраты «?» целиком закрывали 10 органелл, 7-я карточка справа обрезалась пополам без полосы прокрутки, градиента и счётчика скрытых карточек.",
    afterSummary:
      "10 органелл в рамке клетки с выносными линиями; в сайдбаре 288px виден счётчик «10», тонкий скроллбар справа, мягкий белый нижний градиент и пилюля «Ещё 3 ниже ↓».",
    notes: [
      "ДО: на 1280×720 ученик не видел скролла и мог потерять карточки 7–10, а на схеме выглядывали лишь края оверлееных фигур.",
      "ПОСЛЕ: updatePoolScrollHints() отслеживает скролл и ResizeObserver, показывает «Ещё N ниже» с мягким нижним градиентом .il-pool-scroll-wrap::after (height: 44px) и плотнее пакует пул при >5 зонах.",
    ],
    beforeTagCaption: "Скрытые плашками «?» органеллы и резкий срез 7-й карточки без сигналов прокрутки",
    afterTagCaption: "Видимый пул с «10», полосой прокрутки, белым градиентом и «Ещё 3 ниже ↓»",
  },
  {
    id: "imagelabel_l2_after",
    cluster: "imagelabel",
    module: "ImageLabelUI L2 (после проверки)",
    title: "4. ImageLabelUI L2 — внутренние бейджи ✓/✕, открытые органеллы и суженный сайдбар",
    file: "vg_w3b_imagelabel_l2_after_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: [
      "imagelabel_ui:student:finding_1",
      "imagelabel_ui:student:finding_5",
      "imagelabel_ui:visual_critic:finding_6",
    ],
    codeFiles: [
      "frontend/SequenceUI/ImageLabelUI.web.js",
      "tests/visual_gate/audit_wave3b_screens.mjs",
    ],
    beforeSummary:
      "Вынесенный красный крестик/зелёная галочка у границ карточек L2 заступали за рамку в сторону схемы, а левая область схемы была белой подложкой без рисунков над слотами.",
    afterSummary:
      "У каждого пронумерованного слота (1, 2, 3) ✓/✕ размещены внутри правого верхнего угла рамки; органеллы визуально связаны выносными линиями, сайдбар сужен до 288px.",
    notes: [
      "ДО: внешние круглые бейджи сталкивались с соседними линиями и овалами.",
      "ПОСЛЕ: в режиме ввода L2 также используется attachZoneCornerBadge(), освобождая пространство вокруг контуров.",
    ],
    beforeTagCaption: "Вынесенные наружу кружки статуса и плашки без рисунка органелл",
    afterTagCaption: "Внутренние угловые ✓/✕ и чистые выносные линии от органелл",
  },
  {
    id: "click_after",
    cluster: "click_draw",
    module: "ClickUI L1 (разбор ошибки)",
    title: "5. ClickUI L1 — автовысота сайдбара (348px) и однострочные заголовки реестра",
    file: "vg_w3b_click_after_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: ["click_ui:student:finding_5", "click_ui:visual_critic:finding_3"],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js"],
    beforeSummary:
      "Сайдбар справа (320px+) растягивался до нижней границы с огромной пустой белой областью (~60% высоты), а миниатюры снимков имели уменьшенный контейнер.",
    afterSummary:
      "Правая панель настроена на xl:w-[348px] с автовысотой по контенту (lg:self-start, lg:h-auto); строки «1 Митохондрия · Пропущено» и «1 Лишняя отметка №1 · Вне зоны» умещаются в один ряд без переносов.",
    notes: [
      "ДО: пустая нижняя половина сайдбара создавала ощущение оборванного интерфейса при 2 строках реестра.",
      "ПОСЛЕ: снят принудительный height: 100% / lg:self-stretch у правой колонки, ширина 348px на xl не сжимает диаграммы слева (ограничены по высоте), бейджи 24px, а ml-auto выравнивает статусы по правому краю.",
    ],
    beforeTagCaption: "Растянутый сайдбар 320px+ с пустым белым полем внизу",
    afterTagCaption: "Автовысота сайдбара 348px, обе строки реестра («Митохондрия», «Лишняя отметка №1») в один ряд",
  },
  {
    id: "click_l2_after",
    cluster: "click_draw",
    module: "ClickUI L2 (разбор с подписями)",
    title: "6. ClickUI L2 — сохранность блоков «Названия пользователя / Эталонные» и однострочный бейдж «Ошибка названия»",
    file: "vg_w3b_click_l2_after_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: ["click_ui:student:finding_5", "click_ui:visual_critic:finding_3"],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js"],
    beforeSummary:
      "Сайдбар справа имел крупную пустую нижнюю зону, а оба списка подписей под снимками занимали много вертикали в узком окне сравнения.",
    afterSummary:
      "Нижняя скруглённая рамка clickui-result-workspace полностью сохранена над футером, оба блока названий без обрезки внутри карточки; в сайдбаре (348px) «1 Ядро · Найдена» и «2 Митохондрия · Ошибка названия» выстроены в одну строку без потери размера схем.",
    notes: [
      "ДО: широкая правая колонка тянула вниз пустой белый контейнер до футера.",
      "ПОСЛЕ: уменьшены вертикальные отступы тулбара/панелей и высота вьюпорта clamp(172px, calc(100vh - 524px), 290px) при блоках названий — вся карточка разбора (включая нижнюю рамку и оба списка названий) целиком помещается в 504px рабочей зоны на 1280×720.",
      "ПОСЛЕ (сайдбар): ширина xl:w-[348px], компактный бейдж 24px и отступы px-2.5 / gap-1.5 возвращают однострочный ряд для «2 Митохондрия · Ошибка названия» (при 0px потери размера картинок), а ml-auto на пилюле статуса сохраняет ровный правый край при переносе сверхдлинных терминов.",
    ],
    beforeTagCaption: "Пустое поле под реестром в растянутом сайдбаре",
    afterTagCaption: "Целая нижняя рамка карточки, видимые названия и «2 Митохондрия · Ошибка названия» в одну строку",
  },
  {
    id: "click_l3_after",
    cluster: "click_draw",
    module: "ClickUI L3 (контур + подпись, 0 ошибок)",
    title: "7. ClickUI L3 — скрытие «Ошибки (0)», сжатие инспектора (34px), единый контур и бейдж 90.1%",
    file: "vg_w3b_click_l3_after_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: [
      "click_ui:student:finding_4",
      "click_ui:student:finding_5",
      "click_ui:visual_critic:finding_3",
      "draw_ui:student:finding_2",
      "draw_ui:student:finding_4",
      "draw_ui:visual_critic:finding_3",
    ],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js"],
    beforeSummary:
      "При 100% успехе оставались вкладки «Все (1) | Ошибки (0)», высокий 46px баннер с подсказкой для ошибок, пустой высокий сайдбар, дублирующий пунктир на контуре и зелёная плашка «92%» по центру ядра.",
    afterSummary:
      "Вкладки фильтра скрыты при 0 ошибках, инспектор сжат до 34px (только статус успеха), в «Ваш ответ» нет дублирующего пунктира, а точный бейдж «90.1%» вынесен над верхней гранью контура.",
    notes: [
      "ДО: 92% внутри контура закрывало внутреннее ядрышко, расходилось с «91.5%» справа, а поверх зелёного контура шёл фиолетовый пунктир эталона.",
      "ПОСЛЕ: точность _formatPercentValue синхронизирована с реестром («90.1%»), бейдж вынесен за границу контура, а сайдбар сжат до автовысоты.",
    ],
    beforeTagCaption: "Лишние вкладки, «92%» поверх ядра, пунктирный эталон на своём ответе",
    afterTagCaption: "Чистый инспектор 34px, бейдж «90.1%» вне контура, автовысота реестра",
  },
  {
    id: "draw_after",
    cluster: "click_draw",
    module: "DrawUI L1 (контур, 0 ошибок)",
    title: "8. DrawUI L1 — вынос бейджа «76.8%» над контуром, скрытие дублирующего пунктира и лишних вкладок",
    file: "vg_w3b_draw_after_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: [
      "draw_ui:student:finding_2",
      "draw_ui:student:finding_4",
      "draw_ui:visual_critic:finding_3",
    ],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js"],
    beforeSummary:
      "Плашка «77%» сидела в центре обведённой области поверх ядра (не совпадая с «76.8%» в реестре), отображался пунктирный контур эталона на панели ответа, а сайдбар пустовал внизу на 70%.",
    afterSummary:
      "Бейдж «76.8%» вынесен на верхнюю границу контура и совпадает с «Покрытие: 76.8%»; лишние вкладки «Все / Ошибки (0)» скрыты, строка инспектора сжата до 34px, сайдбар компактный.",
    notes: [
      "ДО: округление до целого «77%» расходилось с «76.8%» справа и закрывало органеллу.",
      "ПОСЛЕ: в левом вьюпорте отображается только чистый пользовательский контур с точным процентом снаружи, а снимки получили большую высоту за счёт отсутствия блоков подписей.",
    ],
    beforeTagCaption: "«77%» перекрывало ядро, оставались вкладки фильтра и пустой сайдбар",
    afterTagCaption: "Точный «76.8%» над контуром, без пунктира и дублирующих вкладок",
  },
  {
    id: "draw_l2_after",
    cluster: "click_draw",
    module: "DrawUI L2 (контур + подпись, 0 ошибок)",
    title: "9. DrawUI L2 — чистый обзор контура с «90.1%» и оба блока подписей в кадре 720p",
    file: "vg_w3b_draw_l2_after_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: [
      "draw_ui:student:finding_2",
      "draw_ui:student:finding_4",
      "draw_ui:visual_critic:finding_3",
    ],
    codeFiles: ["frontend/ClickUI/ClickUI.web.js"],
    beforeSummary:
      "На «Ваш ответ» плашка «90%» закрывала ядро (при «90.1%» справа) поверх дублированного пунктира; инспектор и вкладка «Ошибки (0)» отнимали место над снимками, а сайдбар тянулся вниз.",
    afterSummary:
      "Снаружи контура точный процент «90.1%» (в тон реестру), инспектор 34px, фильтр 0-ошибок скрыт, автовысота сайдбара и оба списка названий «Контур 1: Ядро» аккуратно помещаются в кадр.",
    notes: [
      "ДО: расхождение «90%» vs «90.1%», внутренний пунктир эталона и растянутая правая колонка.",
      "ПОСЛЕ: в 1280×720 весь сценарий L2 выглядит сбалансированно: снимки, подписи и реестр читаются с одного взгляда.",
    ],
    beforeTagCaption: "«90%» в центре ядра, пунктирный контур, вкладки при 0 ошибках и пустая колонка",
    afterTagCaption: "Точный «90.1%» над гранью, чистый контур, компактный сайдбар и видимые подписи",
  },
  {
    id: "hier_table_before",
    cluster: "hierarchy",
    module: "SequenceUI Hierarchy (таблица 3×2)",
    title: "10. SequenceUI Таблица — устранение среза 3-й строки «Рекомбинация» и переполнения на 720p",
    file: "vg_w3b_hier_table_before_720.png",
    beforeOrigin: "vg_root",
    beforeSourceLabel: "ДО · Волна 4Б",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_core:student:finding_1",
      "sequence_hierarchy_core:visual_critic:finding_1",
    ],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "tests/sequenceui_hierarchy.test.mjs"],
    beforeSummary:
      "На стартовом масштабе 80% нижняя строка критериев «[3] Рекомбинация» (слоты 3.1 и 3.2) обрезалась нижней границей холста; в сайдбаре 320px вкладки имели римские I–III при колонках «I Кол. / II Кол.».",
    afterSummary:
      "При сужении сайдбара до 272px, уплотнении сетки .seqh-grid и новом авто-fit масштабе (92%) все 3 строки и обе колонки целиком помещаются на экране с нулевым document overflow; вкладки переведены на 1, 2, 3.",
    notes: [
      "ДО: критический Blocker (finding_1) — ученик видел лишь верхнюю половину ячеек 3.1 и 3.2 до ручной прокрутки.",
      "ПОСЛЕ: в рамках исправления П1 .seqh-viewport приведён к clamp(300px, calc(100vh - 320px), 680px) — DOM-сенсор viewport_overflow на всех 15 экранах иерархий перешёл в PASS.",
    ],
    beforeTagCaption: "Масштаб 80%: нижняя строка «3 Рекомбинация» срезана краем холста",
    afterTagCaption: "Масштаб 92%: вся таблица 3×2 целиком в кадре + арабские вкладки 1, 2, 3",
  },
  {
    id: "hier_large_before",
    cluster: "hierarchy",
    module: "SequenceUI Hierarchy (5-уровневое дерево)",
    title: "11. SequenceUI Дерево (5 уровней) — полное вмещение узлов 2.2–4.4, арабские 1–5 и аккордеон",
    file: "vg_w3b_hier_large_before_720.png",
    beforeOrigin: "vg_root",
    beforeSourceLabel: "ДО · Волна 4Б",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_advanced:visual_critic:finding_1",
      "sequence_hierarchy_advanced:visual_critic:finding_2",
      "sequence_hierarchy_advanced:visual_critic:finding_3",
      "sequence_hierarchy_advanced:visual_critic:finding_7",
      "sequence_hierarchy_advanced:wildcard:finding_1",
      "sequence_hierarchy_advanced:wildcard:finding_2",
      "sequence_hierarchy_advanced:wildcard:finding_5",
    ],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "tests/sequenceui_hierarchy.test.mjs"],
    beforeSummary:
      "При масштабе 60% правые узлы 2.2, 3.3, 4.4 обрезались границей холста, миникарта перекрывала узел 5.3, а в 320px сайдбаре с римскими I–III все группы были раскрыты и 4-я карточка срезалась пополам.",
    afterSummary:
      "Вся 5-уровневая схема (1.1–5.3) целиком помещается при 62% в широкой левой зоне (сайдбар 272px), уровни аккордеона получили арабские цифры 1–5, а ярусы 2–5 изначально свёрнуты без обрезки текста.",
    notes: [
      "ДО: 7 Blocker/Major замечаний — потеря правых узлов, обрыв карточки «Класс Двудольные» и наложение миникарты на 5.3.",
      "ПОСЛЕ: кнопка переключения миникарты в тулбаре сохранена (согласно утвержденному решению), сама плашка миникарты автоматически скрывается при полном вмещении схемы в окно и имеет защитный нижний отступ 92px при зуме/скролле.",
    ],
    beforeTagCaption: "Срез правых узлов 2.2/3.3/4.4, миникарта поверх 5.3 и срез в сайдбаре I–III",
    afterTagCaption: "Все узлы 1.1–5.3 в кадре (62%), нумерация 1–5 и чистый свёрнутый аккордеон",
  },
  {
    id: "hier_multislot_after",
    cluster: "hierarchy",
    module: "SequenceUI Hierarchy (разбор с мультислотами)",
    title: "12. SequenceUI Мультислот — полное отображение нижнего уровня «3 Ключевые процессы» без среза",
    file: "vg_w3b_hier_multislot_after_720.png",
    beforeOrigin: "vg_root",
    beforeSourceLabel: "ДО · Волна 4Б",
    viewport: "1280×720",
    findingKeys: [
      "sequence_hierarchy_advanced:visual_critic:finding_2",
      "sequence_hierarchy_advanced:visual_critic:finding_3",
      "sequence_hierarchy_advanced:visual_critic:finding_7",
      "sequence_hierarchy_advanced:wildcard:finding_1",
      "sequence_hierarchy_advanced:wildcard:finding_5",
    ],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js", "tests/sequenceui_hierarchy.test.mjs"],
    beforeSummary:
      "При 60% нижний край ячейки 3.1 («Фотосинтез») обрезался границей холста, а ошибочный/пропущенный слоты в мультиблоке выводились простым центрированным текстом вместо карточек элементов.",
    afterSummary:
      "Авто-fit 68% целиком вмещает все 3 уровня с запасом снизу и 0 overflow; ошибочный выбор в 2.1 (✕ Лизосома / ✓ Хлоропласт) и пропущенный слот в 2.2 (⊕ Лизосома · Пропущено) оформлены как однотипные карточки элементов.",
    notes: [
      "ДО: высокая шапка обрезала 3-й уровень, а пропуски/ошибки в узлах 2.1 и 2.2 выглядели как сырой текст внутри общей рамки, не считываясь как пропущенный или заменяемый элемент.",
      "ПОСЛЕ: неверные (.seqh-slot--incorrect) и пропущенные (.seqh-slot--missed) слоты рендерятся тем же типом элементарного контейнера (<button disabled>), что и соседние верные карточки ✓ — с единой левой осью иконок (✕, ✓, ⊕) и чёткой пунктирной рамкой под пропущенный элемент; на одиночных узлах (data-slot-count='1') двойная обводка подавлена.",
      "ПОСЛЕ (геометрия): вычисление fit-zoom (68%) учитывает реальный bbox содержимого + буфер 12px и коэффициент 0.98.",
    ],
    beforeTagCaption: "Масштаб 60%: низ слота 3.1 подрезан + пропуски/ошибки простым текстом",
    afterTagCaption: "Масштаб 68%: вся схема в кадре + единые карточки элементов для ошибок и пропусков",
  },
  {
    id: "oa_multi_sim_after",
    cluster: "open_answer",
    module: "OpenAnswerUI Multi-Simultaneous",
    title: "13. OpenAnswerUI (несколько вопросов) — уплотнение, липкая панель действий и снятие ручки resize",
    file: "vg_oa_multi_sim_after_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: [
      "open_answer_variants:student:finding_1",
      "open_answer_variants:student:finding_6",
      "open_answer_variants:visual_critic:finding_1",
    ],
    codeFiles: [
      "frontend/OpenAnswerUI/OpenAnswerUI.web.js",
      "tests/open_answer_ui_multi_stage3.test.mjs",
    ],
    beforeSummary:
      "На 1280×720 карточка «Вопрос 2» обрезалась снизу прямо по блоку «Эталонный ответ», футер с кнопкой «К результатам →» уходил за экран, а у проверенного поля Q2 торчал маркер изменения размера (///).",
    afterSummary:
      "«Описание случая», «Вопрос 1», «Вопрос 2» целиком с эталоном и липкая панель «Неверно / К результатам →» видны в одном кадре; на проверенном поле установлена защита resize-none.",
    notes: [
      "ДО: 2 Blocker по потере нижней кнопки перехода и Major по ложному курсору resize-y у проверенного ответа.",
      "ПОСЛЕ: уменьшены вертикальные отступы и базовая высота textarea (56px), футер стал sticky bottom-2, при этом поля в DOM не переведены в disabled ради контракта локальных правок.",
    ],
    beforeTagCaption: "«Вопрос 2» срезан по «Эталонному ответу», футер ушёл вниз, у textarea виден ///",
    afterTagCaption: "Оба вопроса + эталоны + липкий футер «К результатам →» видны, resize снят",
  },
  {
    id: "test_img_after",
    cluster: "test_img",
    module: "TestUI Image Options",
    title: "14. TestUI (варианты-схемы) — сетка на 3 колонки, счётчик «1 из 1» и вынос лупы из рисунка",
    file: "vg_test_img_after_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: [
      "test_ui_variants:student:finding_3",
      "test_ui_variants:wildcard:finding_3",
      "test_ui_variants:wildcard:finding_4",
    ],
    codeFiles: [
      "frontend/TestUI/TestUI.question.js",
      "frontend/assets/locales/{ru,en,uk}.json",
      "tests/testui_multiple_choice_indicators.test.mjs",
      "tests/testui_question_image_lightbox.test.mjs",
    ],
    beforeSummary:
      "3 карточки вариантов занимали лишь ~65% ширины с белой дырой справа, отсутствовал счётчик «Вопрос 1 из 1», бейдж/радиокнопка/крупная серая лупа накладывались прямо на схематичные рисунки внутри двойной рамки.",
    afterSummary:
      "Добавлен «Вопрос 1 из 1» и 3-колоночная сетка sm:grid-cols-3 на всю ширину; у невыбранного «Вариант 3» есть чёткая граница; статус, внешняя лупа и чистое изображение разделены по 3 непересекающимся зонам.",
    notes: [
      "ДО: двойная вложенная рамка вокруг картинки и наложение контролов на анатомические схемы.",
      "ПОСЛЕ: [data-testui='image-option-header'] выделен отдельной верхней строкой, внешняя кнопка [data-testui='image-option-zoom'] вынесена соседом вне <label>, сам рисунок избавлен от лишней обводки.",
    ],
    beforeTagCaption: "Широкая пустая полоса справа, двойные рамки и наложение лупы/бейджей на схемы",
    afterTagCaption: "«Вопрос 1 из 1», полная 3-колоночная сетка, чистые рисунки и внешняя кнопка лупы",
  },
  {
    id: "sequence3_before",
    cluster: "sequence_classic",
    module: "SequenceUI Classic (3 уровня)",
    title: "15. SequenceUI Classic (3 уровня) — уплотнение вертикального ритма для надёжного запаса на 720px",
    file: "vg_sequence3_before_720.png",
    beforeOrigin: "wave4c1_after",
    beforeSourceLabel: "ДО · после 4C-1",
    viewport: "1280×720",
    findingKeys: ["sequence_classic_control:wildcard:finding_5"],
    codeFiles: ["frontend/SequenceUI/SequenceUI.web.js"],
    beforeSummary:
      "На 3-уровневой карточке вертикальные отступы контейнера (gap-2.5 p-4, слоты min-h-[2.45rem]) прижимали пул элементов и кнопку «Проверить» вплотную к 720px, оставляя минимальный запас при более длинных формулировках.",
    afterSummary:
      "Уплотнены отступы заголовка (mb-1.5), карточек этапов (p-2.5 sm:p-3), сетки слотов (gap-2) и минимальная высота слотов/элементов (min-h-[2rem]) — нижний край карточки поднялся выше с чистым отступом снизу.",
    notes: [
      "ДО: любой перенос текста на 2 строки в карточках пула грозил вытолкнуть кнопку «Проверить» за высоту экрана 720px.",
      "ПОСЛЕ: при 1-строчных и компактных многоуровневых задачах весь сценарий укладывается заметно выше нижней границы 1280×720.",
    ],
    beforeTagCaption: "Плотная посадка всей 3-уровневой карточки почти до нижней кромки 720px",
    afterTagCaption: "Более компактный вертикальный ритм и увеличенный запас под карточкой",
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

function ensureBaselineFrozenAndValidateImages() {
  fs.mkdirSync(BEFORE_DIR, { recursive: true });
  for (const pair of PAIRS) {
    const beforeTarget = path.join(BEFORE_DIR, pair.file);
    if (!fs.existsSync(beforeTarget)) {
      const sourceDir = pair.beforeOrigin === "vg_root" ? VG_DIR : WAVE4C1_AFTER_DIR;
      const sourcePath = path.join(sourceDir, pair.file);
      if (!fs.existsSync(sourcePath)) {
        throw new Error(`Missing baseline source PNG for ${pair.id}: ${sourcePath}`);
      }
      fs.copyFileSync(sourcePath, beforeTarget);
    }

    for (const [label, dir] of [
      ["wave4c2_before", BEFORE_DIR],
      ["wave4c2_after", AFTER_DIR],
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
  ensureBaselineFrozenAndValidateImages();

  const sensorsCurrent = readJson(path.join(AFTER_DIR, "sensors_report.json"), "sensors_report.json");
  const sensorsWave3b = readJson(path.join(AFTER_DIR, "wave3b_sensors.json"), "wave3b_sensors.json");
  const sensorsHier = readJson(
    path.join(AFTER_DIR, "wave3b_hierarchy_sensors.json"),
    "wave3b_hierarchy_sensors.json"
  );
  const criticReports = readJson(path.join(VG_DIR, "wave4b_critic_reports.json"), "wave4b_critic_reports.json");

  const findingIndex = buildCriticFindingIndex(criticReports);
  const targetedFindings = WAVE4C2_FINDING_KEYS.map((key) => {
    const entry = findingIndex.get(key);
    if (!entry) {
      throw new Error(`4C-2 finding key missing from wave4b_critic_reports.json: ${key}`);
    }
    return entry;
  });

  const coveredKeys = new Set(PAIRS.flatMap((p) => p.findingKeys));
  for (const k of WAVE4C2_FINDING_KEYS) {
    if (!coveredKeys.has(k)) {
      throw new Error(`4C-2 finding key not linked to any visual pair: ${k}`);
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
      src: `./wave4c2_before/${pair.file}`,
      phase: "BEFORE",
      phaseLabel: pair.beforeSourceLabel,
      pairTitle: pair.title,
      caption: `${pair.title} — ${pair.beforeSourceLabel}: ${pair.beforeTagCaption}`,
    });
    const afterSlideIdx = lightboxSlides.length;
    lightboxSlides.push({
      src: `./wave4c2_after/${pair.file}`,
      phase: "AFTER",
      phaseLabel: "ПОСЛЕ · Подфаза 4C-2",
      pairTitle: pair.title,
      caption: `${pair.title} — ПОСЛЕ (Подфаза 4C-2): ${pair.afterTagCaption}`,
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
            <img src="./wave4c2_before/${escapeHtml(pair.file)}" alt="${escapeHtml(pair.title)} — ${escapeHtml(pair.beforeSourceLabel)}" loading="lazy" />
          </button>
        </figure>
        <figure>
          <figcaption><span class="tag tag-after">ПОСЛЕ · Подфаза 4C-2</span> ${escapeHtml(pair.afterTagCaption)}</figcaption>
          <button type="button" class="shot-btn" data-slide-index="${afterSlideIdx}" aria-label="Увеличить скриншот ПОСЛЕ: ${escapeHtml(pair.title)}">
            <img src="./wave4c2_after/${escapeHtml(pair.file)}" alt="${escapeHtml(pair.title)} — ПОСЛЕ (Подфаза 4C-2)" loading="lazy" />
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
    "В этом отчёте сопоставлены 15 пар «ДО / ПОСЛЕ» на разрешении 1280×720 в светлой теме; варианты на 1280×800 проверены всеми автоматическими DOM-сенсорами (0 замечаний), но сами *_800.png в таблицах отчёта не дублируются и глазами отдельно не просматривались.",
    "Независимая слепая панель критиков (П2/П3) на свежих скриншотах wave4c2_after/ не запускалась — в подфазе выполнена полная проверка DOM-сенсорами (72/72 экранов, 0 замечаний) и прямой авторский визуальный осмотр пар.",
    "Остаточные визуальные нюансы, зафиксированные честно при осмотре PNG: 1) на vg_w3b_hier_l2_before_720.png длинный текст в узком <input> названия уровня (~172px) прокручивается по правому краю инпута; 2) на vg_w3b_hier_large_before_720.png плашка миникарты автоматически скрывается при полном вмещении схемы (кнопка в тулбаре остаётся активной).",
    "Не проверялись тёмная тема (dark), тема light-b, мобильные/узкие экраны (< 1024px), локали en/uk в Playwright и живые интерактивные переходы (drag-and-drop, наведение на инспектор в ClickUI/DrawUI).",
    "Финальный прогон Vitest с 0 сбоев выполнен с ограниченным параллелизмом (npx vitest run --maxWorkers=2 --testTimeout=15000: 138 passed | 4 skipped, 1075 passed | 12 skipped), так как стандартный запуск без ограничений давал 5000ms таймаут под нагрузкой в старых тестах парсинга welcome.html (welcome_hosted_auth.test.mjs, i18n_lang_switcher.test.mjs). Экран результатов S3 оставлен до подфазы 4C-4.",
  ];

  const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ACTRA — Отчёт «ДО / ПОСЛЕ» по подфазе 4C-2</title>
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
        <h1>ACTRA — Визуальный отчёт «ДО / ПОСЛЕ» по подфазе 4C-2</h1>
        <p class="subtitle">
          Геометрия <code>1280&times;720</code>, коллизии и прокрутка (<code>P1</code>):
          <code>ImageLabelUI</code> (L1, L2, плотная 10 зон), <code>ClickUI</code> и <code>DrawUI</code>,
          <code>SequenceUI Hierarchy</code> (таблица, 5-уровневое дерево, мультислот),
          <code>OpenAnswerUI</code> (multi-simultaneous), <code>TestUI</code> (варианты-схемы) и <code>SequenceUI Classic</code> (3+ уровней).
        </p>
      </div>
      <span class="verdict-pill">DOM-сенсоры: ${totalSensorChecks - totalSensorFindings} / ${totalSensorChecks} PASS</span>
    </header>

    <div class="summary-grid">
      <div class="stat-card">
        <div class="stat-label">Парных экранов ДО / ПОСЛЕ</div>
        <div class="stat-value">${PAIRS.length}</div>
        <div class="stat-note">30 PNG (1280&times;720) в <code>wave4c2_before/</code> и <code>wave4c2_after/</code></div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Замечаний волны 4Б (4C-2)</div>
        <div class="stat-value good">${targetedFindings.length}</div>
        <div class="stat-note">${blockerFindingsCount} Blocker &middot; ${majorFindingsCount} Major &middot; ${minorFindingsCount} Minor</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">DOM-сенсоры после 4C-2</div>
        <div class="stat-value good">${totalSensorChecks - totalSensorFindings} / ${totalSensorChecks} PASS</div>
        <div class="stat-note">${currentRunsCount} <code>current</code> + ${wave3bRunsCount} <code>wave3b</code> + ${hierRunsCount} <code>hierarchy</code> &rarr; ${totalSensorFindings} замечаний</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Регрессия кода 4C-2</div>
        <div class="stat-value good">Vitest + CSS + i18n</div>
        <div class="stat-note"><code>npx vitest run --maxWorkers=2 --testTimeout=15000</code>: 138 файлов (1075 passed, 12 skipped; 4 файла skipped) &middot; CSS build OK &middot; i18n CI: 0 утечек</div>
      </div>
    </div>

    <section class="panel">
      <h2>Сводка 15 сопоставимых экранов «ДО / ПОСЛЕ»</h2>
      <p class="lead">Клик по любой строке ведёт к соответствующей паре, а клик по картинке открывает полноэкранный просмотр с переключением <code>&larr;</code> / <code>&rarr;</code> (для 12 неиерархических сценариев этап «ДО» снят с итога 4C-1, для 3 иерархических сценариев — с базового эталона волны 4Б).</p>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Модуль / PNG</th>
            <th>ДО</th>
            <th>ПОСЛЕ (Подфаза 4C-2)</th>
            <th>Ключи 4Б</th>
          </tr>
        </thead>
        <tbody>
          ${summaryTableRows}
        </tbody>
      </table>
    </section>

    <section class="panel">
      <h2>Реестр целевых замечаний волны 4Б, вошедших в 4C-2 (${targetedFindings.length})</h2>
      <p class="lead">Данные извлечены программно из <code>wave4b_critic_reports.json</code> без сокращения уровней критичности (${blockerFindingsCount} Blocker и ${majorFindingsCount} Major).</p>
      <details class="accordion">
        <summary>Показать все ${targetedFindings.length} замечаний слепых критиков (Волна 4Б &rarr; Подфаза 4C-2)</summary>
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
