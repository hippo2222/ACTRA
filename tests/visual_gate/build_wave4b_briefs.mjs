import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildPanelBriefs } from "./critic_brief_builder.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const VG_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate");

function shot(filename) {
  const absPath = path.join(VG_DIR, filename).replace(/\\/g, "/");
  if (!fs.existsSync(absPath)) {
    throw new Error(`Missing screenshot required for Wave 4B brief: ${absPath}`);
  }
  return absPath;
}

const GROUPS = [
  {
    wave: 1,
    passport: {
      screenId: "imagelabel_ui",
      persona: "Школьник или студент, изучающий строение объекта по схеме с подписями",
      primaryJob: "Соотнести подписи с областями на изображении и после проверки увидеть, какие зоны отмечены верно, а какие нет",
      usageContext: "Набор экранов сопоставления подписей на схеме (обычный, плотный со множеством зон, текстовый ввод подписей) до и после проверки на ширине 1280x720",
      screenshots: [
        shot("vg_w3b_imagelabel_l1_before_720.png"),
        shot("vg_w3b_imagelabel_l1_after_720.png"),
        shot("vg_w3b_imagelabel_l1_dense_before_720.png"),
        shot("vg_w3b_imagelabel_l2_after_720.png"),
      ],
    },
    roles: ["student", "visual_critic"],
  },
  {
    wave: 1,
    passport: {
      screenId: "click_ui",
      persona: "Ученик, выполняющий задание по поиску и отметке целевых структур на схеме",
      primaryJob: "Поставить отметки (и при повышенной сложности ввести подписи или обвести контур) и сразу понять по разбору, куда нужно было попасть",
      usageContext: "Скриншоты задания на поиск области на изображении (простой поиск до и после ошибки, клик с подписью и обводка с подписью после проверки) при 1280x720",
      screenshots: [
        shot("vg_w3b_click_before_720.png"),
        shot("vg_w3b_click_after_720.png"),
        shot("vg_w3b_click_l2_after_720.png"),
        shot("vg_w3b_click_l3_after_720.png"),
      ],
    },
    roles: ["student", "visual_critic"],
  },
  {
    wave: 1,
    passport: {
      screenId: "draw_ui",
      persona: "Студент, тренирующий распознавание анатомических или биологических областей через рисование контура",
      primaryJob: "Обвести целевую область на схеме (и подписать её на повышенной сложности), а после проверки сопоставить свой контур с эталоном",
      usageContext: "Скриншоты задания с обводкой области на схеме (базовый и с текстовой подписью) в состояниях до и после проверки на 1280x720",
      screenshots: [
        shot("vg_w3b_draw_before_720.png"),
        shot("vg_w3b_draw_after_720.png"),
        shot("vg_w3b_draw_l2_before_720.png"),
        shot("vg_w3b_draw_l2_after_720.png"),
      ],
    },
    roles: ["student", "visual_critic"],
  },
  {
    wave: 2,
    passport: {
      screenId: "s3_results",
      persona: "Самообучающийся ученик, только что завершивший тренировочный комплекс из нескольких заданий",
      primaryJob: "Оценить итоговый успех комплекса, увидеть динамику по итерациям и быстро понять, какие задания требуют повторного разбора",
      usageContext: "Финальный экран результатов комплекса в трёх состояниях (частичный успех за 1 итерацию, прогресс за 3 итерации и безошибочное 100-процентное прохождение) на 1280x720",
      screenshots: [
        shot("vg_w3b_s3_results_720.png"),
        shot("vg_w3b_s3_results_3iter_720.png"),
        shot("vg_w3b_s3_results_perfect_720.png"),
      ],
    },
    roles: ["student", "wildcard"],
  },
  {
    wave: 2,
    passport: {
      screenId: "sequence_hierarchy_core",
      persona: "Школьник или студент, систематизирующий понятия в иерархическом дереве или двумерной таблице",
      primaryJob: "Расставить карточки по узлам дерева или ячейкам таблицы и после проверки легко различить верные и ошибочные позиции",
      usageContext: "Базовые режимы иерархического дерева и двумерной таблицы критериев в состояниях до ответа и после проверки при 1280x720",
      screenshots: [
        shot("vg_w3b_hier_tree_l1_before_720.png"),
        shot("vg_w3b_hier_tree_l1_after_720.png"),
        shot("vg_w3b_hier_table_before_720.png"),
        shot("vg_w3b_hier_table_after_720.png"),
      ],
    },
    roles: ["student", "visual_critic"],
  },
  {
    wave: 2,
    passport: {
      screenId: "sequence_hierarchy_advanced",
      persona: "Продвинутый ученик, проходящий сложную иерархическую схему с вводом названий, крупным деревом или групповыми узлами",
      primaryJob: "Ориентироваться в многоуровневой схеме или вводить пропущенные названия уровней и узлов без путаницы и визуальной перегрузки",
      usageContext: "Скриншоты иерархического задания: ввод названий уровней, самостоятельный ввод узлов, крупная 5-уровневая схема со списком-аккордеоном и групповые узлы с несколькими карточками после проверки (1280x720)",
      screenshots: [
        shot("vg_w3b_hier_l2_after_720.png"),
        shot("vg_w3b_hier_l3_after_720.png"),
        shot("vg_w3b_hier_large_before_720.png"),
        shot("vg_w3b_hier_multislot_after_720.png"),
      ],
    },
    roles: ["visual_critic", "wildcard"],
  },
  {
    wave: 3,
    passport: {
      screenId: "open_answer_variants",
      persona: "Студент, формулирующий свободный письменный ответ по ключевым понятиям темы",
      primaryJob: "Прочитать вопрос, дать ответ и после проверки чётко увидеть, какие ключевые смыслы засчитаны, каких не хватило и каков эталон",
      usageContext: "Скриншоты развёрнутого письменного ответа после проверки: одиночный вопрос, одновременный разбор ситуации из 2 вопросов и пошаговые рассуждения (обычная проверка и повтор) на 1280x720",
      screenshots: [
        shot("vg_open_answer_after_720.png"),
        shot("vg_oa_multi_sim_after_720.png"),
        shot("vg_oa_multi_seq_step1_checked_720.png"),
        shot("vg_oa_multi_seq_retry_720.png"),
      ],
    },
    roles: ["student", "visual_critic"],
  },
  {
    wave: 3,
    passport: {
      screenId: "test_ui_variants",
      persona: "Ученик, проходящий тестовые задания с выбором варианта или текстовым вводом ответа",
      primaryJob: "Быстро понять текущий вопрос, состояние ответов по тесту и разбор ошибок с эталоном после проверки",
      usageContext: "Экраны тестовых вопросов после проверки: одиночный выбор, свободный ввод ответа, множественный выбор нескольких вариантов и выбор среди вариантов-схем при 1280x720",
      screenshots: [
        shot("vg_test_l1_after_720.png"),
        shot("vg_test_l2_after_720.png"),
        shot("vg_test_multi_after_720.png"),
        shot("vg_test_img_after_720.png"),
      ],
    },
    roles: ["student", "wildcard"],
  },
  {
    wave: 3,
    passport: {
      screenId: "mistakes_ui_control",
      persona: "Ученик, проверяющий учебный фрагмент на смысловые ошибки или выбирающий верную формулировку",
      primaryJob: "После проверки сразу увидеть, какие ошибки в тексте найдены, где был лишний клик и как звучит верная формулировка",
      usageContext: "Экраны разбора текстовых ошибок после ответа: короткий текст, многоабзацный текст и выбор верного варианта формулировки на 1280x720",
      screenshots: [
        shot("vg_mistakes_errors_after_720.png"),
        shot("vg_mistakes_long_after_720.png"),
        shot("vg_mistakes_choice_after_720.png"),
      ],
    },
    roles: ["visual_critic"],
  },
  {
    wave: 3,
    passport: {
      screenId: "sequence_classic_control",
      persona: "Студент, выстраивающий последовательность шагов или этапов процесса",
      primaryJob: "Расставить шаги процесса в правильном порядке по одному или нескольким уровням и чётко сравнить свой порядок с правильным после проверки",
      usageContext: "Классический экран упорядочивания шагов: 1 уровень до ответа, 1 уровень после частично неверного ответа и 3-уровневое распределение до ответа при 1280x720",
      screenshots: [
        shot("vg_sequence_before_720.png"),
        shot("vg_sequence_after_720.png"),
        shot("vg_sequence3_before_720.png"),
      ],
    },
    roles: ["wildcard"],
  },
];

const flatBriefs = [];
for (const entry of GROUPS) {
  const panel = buildPanelBriefs(entry.passport, entry.roles);
  for (const b of panel) {
    flatBriefs.push({
      wave: entry.wave,
      screenId: entry.passport.screenId,
      role: b.role,
      screenshots: entry.passport.screenshots,
      prompt: b.prompt,
    });
  }
}

const outPath = path.join(VG_DIR, "wave4b_critic_briefs.json");
fs.writeFileSync(
  outPath,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      totalGroups: GROUPS.length,
      totalBriefs: flatBriefs.length,
      briefs: flatBriefs,
    },
    null,
    2
  ),
  "utf8"
);

console.log(
  JSON.stringify(
    {
      outPath,
      totalGroups: GROUPS.length,
      totalBriefs: flatBriefs.length,
      byWave: [1, 2, 3].map((w) => ({
        wave: w,
        count: flatBriefs.filter((b) => b.wave === w).length,
        items: flatBriefs.filter((b) => b.wave === w).map((b) => `${b.screenId}:${b.role}`),
      })),
    },
    null,
    2
  )
);
