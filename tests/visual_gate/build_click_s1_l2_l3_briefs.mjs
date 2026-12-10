/**
 * Programmatically builds isolated Zero-Context Blind Critic briefs for
 * S1 ClickUI Level 2 (click + label) and Level 3 (outline + label) (Principles P2 & P3).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCriticBrief, validateFullCoverage } from "./critic_brief_builder.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const AUDIT_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate", "click_s1_audit");

function p(name) {
  return path.join(AUDIT_DIR, name);
}

const ALL_L23_PNGS = [
  p("l2_01_before_clicks_1280x800.png"),
  p("l2_01_before_clicks_1280x720.png"),
  p("l2_02_after_3_clicks_1280x800.png"),
  p("l2_02_after_3_clicks_1280x720.png"),
  p("l2_03_after_10_clicks_1280x800.png"),
  p("l2_03_after_10_clicks_1280x720.png"),
  p("l2_04_after_check_1280x800.png"),
  p("l2_04_after_check_1280x720.png"),
  p("l3_01_before_draw_1280x800.png"),
  p("l3_01_before_draw_1280x720.png"),
  p("l3_02_after_3_outlines_1280x800.png"),
  p("l3_02_after_3_outlines_1280x720.png"),
  p("l3_03_after_check_1280x800.png"),
  p("l3_03_after_check_1280x720.png"),
];

for (const imgPath of ALL_L23_PNGS) {
  if (!fs.existsSync(imgPath)) {
    throw new Error(`Missing L2/L3 screenshot: ${imgPath}`);
  }
}

const STUDENT_PERSONA =
  "Самообучающийся студент-медик, который уже прошёл базовый уровень знакомства с костями кисти и теперь закрепляет материал на повышенных уровнях сложности (самостоятельно подписывает структуры и обводит их контуры).";

const BRIEF_SPECS = [
  {
    briefId: "click_l2_input_student_800",
    role: "student",
    viewport: "1280x800",
    passport: {
      screenId: "click_s1_l2_before_and_3clicks_800",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Поставить отметки на костях кисти и самостоятельно вписать анатомические названия каждой отмеченной кости без подсказки списка целей.",
      usageContext:
        "Уровень 2/3. Первый снимок — до кликов (0 отметок), второй снимок — после 3 кликов с введёнными подписями.",
      screenshots: [
        p("l2_01_before_clicks_1280x800.png"),
        p("l2_02_after_3_clicks_1280x800.png"),
      ],
    },
  },
  {
    briefId: "click_l2_dense_and_check_visual_720",
    role: "visual_critic",
    viewport: "1280x720",
    passport: {
      screenId: "click_s1_l2_10clicks_and_check_720",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Проверить 10 подписанных отметок и разобрать ошибки по попаданиям и текстовым подписям на экране ноутбука 1280x720.",
      usageContext:
        "Уровень 2/3, разрешение 1280x720. Первый снимок — после 10 кликов с подписями до проверки, второй снимок — сразу после нажатия проверки.",
      screenshots: [
        p("l2_03_after_10_clicks_1280x720.png"),
        p("l2_04_after_check_1280x720.png"),
      ],
    },
  },
  {
    briefId: "click_l2_post_check_methodist_800",
    role: "methodist",
    viewport: "1280x800",
    passport: {
      screenId: "click_s1_l2_after_check_800",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Понять, какие кости найдены и названы верно, где ошибка в названии, а где промах по координатам, и сопоставить это со снимком.",
      usageContext:
        "Уровень 2/3, 1280x800. Первый снимок — состояние после 10 отметок с подписями (до проверки), второй — экран разбора после проверки.",
      screenshots: [
        p("l2_03_after_10_clicks_1280x800.png"),
        p("l2_04_after_check_1280x800.png"),
      ],
    },
  },
  {
    briefId: "click_l2_before_720_coverage",
    role: "wildcard",
    viewport: "1280x720",
    passport: {
      screenId: "click_s1_l2_0_to_3clicks_720",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Быстро понять правила задания на уровне 2 и вписать первые 3 названия костей без обрезки текста и путаницы.",
      usageContext:
        "Уровень 2/3, 1280x720. Первый снимок — пустой экран до кликов, второй — после 3 кликов и ввода названий.",
      screenshots: [
        p("l2_01_before_clicks_1280x720.png"),
        p("l2_02_after_3_clicks_1280x720.png"),
      ],
    },
  },
  {
    briefId: "click_l3_draw_student_800",
    role: "student",
    viewport: "1280x800",
    passport: {
      screenId: "click_s1_l3_before_and_3outlines_800",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Обвести контуры костей кисти на изображении и подписать их анатомические названия на 3-м уровне сложности.",
      usageContext:
        "Уровень 3/3, 1280x800. Первый снимок — до начала обводки, второй — после обводки 3 костей и ввода подписей.",
      screenshots: [
        p("l3_01_before_draw_1280x800.png"),
        p("l3_02_after_3_outlines_1280x800.png"),
      ],
    },
  },
  {
    briefId: "click_l3_check_visual_720",
    role: "visual_critic",
    viewport: "1280x720",
    passport: {
      screenId: "click_s1_l3_outlines_and_check_720",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Оценить удобство обводки 3 контуров и наглядность разбора покрытия контуров и подписей после проверки на 1280x720.",
      usageContext:
        "Уровень 3/3, 1280x720. Первый снимок — после 3 обводок до проверки, второй — после нажатия проверки.",
      screenshots: [
        p("l3_02_after_3_outlines_1280x720.png"),
        p("l3_03_after_check_1280x720.png"),
      ],
    },
  },
  {
    briefId: "click_l3_before_and_check_methodist_both",
    role: "methodist",
    viewport: "1280x720_and_1280x800",
    passport: {
      screenId: "click_s1_l3_start_720_and_check_800",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Понять стартовую задачу 3-го уровня сложности и осмысленно разобрать оценку контуров (проценты покрытия, порог, подписи) после проверки.",
      usageContext:
        "Уровень 3/3. Первый снимок — стартовый экран до обводки (1280x720), второй — экран разбора после проверки (1280x800).",
      screenshots: [
        p("l3_01_before_draw_1280x720.png"),
        p("l3_03_after_check_1280x800.png"),
      ],
    },
  },
];

const built = BRIEF_SPECS.map((spec) => {
  const prompt = buildCriticBrief({
    passport: spec.passport,
    role: spec.role,
    minFindings: 0,
  });
  return {
    briefId: spec.briefId,
    role: spec.role,
    viewport: spec.viewport,
    screenId: spec.passport.screenId,
    screenshots: spec.passport.screenshots,
    prompt,
  };
});

// Enforce Principle P3: 100% coverage of all 720p screenshots
validateFullCoverage(ALL_L23_PNGS, built);

const outPath = path.join(AUDIT_DIR, "critic_l2_l3_briefs.json");
fs.writeFileSync(outPath, JSON.stringify(built, null, 2), "utf-8");
console.log(`Built ${built.length} validated L2/L3 blind critic briefs -> ${outPath}`);
