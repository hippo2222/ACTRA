/**
 * Programmatically builds isolated Zero-Context Blind Critic briefs for the
 * 4-state S1 ClickUI audit (Principles P2 & P3).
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

const ALL_PNGS = [
  p("01_before_clicks_1280x800.png"),
  p("01_before_clicks_1280x720.png"),
  p("02_after_few_clicks_1280x800.png"),
  p("02_after_few_clicks_1280x720.png"),
  p("03_after_10_clicks_1280x800.png"),
  p("03_after_10_clicks_1280x720.png"),
  p("04_after_check_1280x800.png"),
  p("04_after_check_1280x720.png"),
];

for (const imgPath of ALL_PNGS) {
  if (!fs.existsSync(imgPath)) {
    throw new Error(`Missing screenshot: ${imgPath}`);
  }
}

const STUDENT_PERSONA =
  "Самообучающийся студент-медик, который изучает анатомию костей кисти по визуальным схемам и хочет натренировать насмотренность.";

const BRIEF_SPECS = [
  {
    briefId: "click_s1_start_to_3clicks_student_800",
    role: "student",
    viewport: "1280x800",
    passport: {
      screenId: "click_s1_before_and_3clicks_800",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Найти и отметить на изображении кисти нужные анатомические структуры на первом уровне знакомства с темой.",
      usageContext:
        "Первый снимок — экран сразу после открытия задания (0 отметок). Второй снимок — после первых 3 отметок на изображении (до нажатия проверки).",
      screenshots: [
        p("01_before_clicks_1280x800.png"),
        p("02_after_few_clicks_1280x800.png"),
      ],
    },
  },
  {
    briefId: "click_s1_start_to_3clicks_visual_720",
    role: "visual_critic",
    viewport: "1280x720",
    passport: {
      screenId: "click_s1_before_and_3clicks_720",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Быстро ориентироваться в списке структур и точно расставлять отметки на изображении без потери обзора на компактном ноутбуке.",
      usageContext:
        "Разрешение 1280x720. Первый снимок — до отметок, второй снимок — после первых 3 отметок на изображении.",
      screenshots: [
        p("01_before_clicks_1280x720.png"),
        p("02_after_few_clicks_1280x720.png"),
      ],
    },
  },
  {
    briefId: "click_s1_10clicks_to_check_student_800",
    role: "student",
    viewport: "1280x800",
    passport: {
      screenId: "click_s1_10clicks_and_after_check_800",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Завершить серию отметок, проверить ответ и понятно разобрать, какие кости найдены верно, где были промахи и что пропущено.",
      usageContext:
        "Первый снимок — после 10 отметок на изображении (до проверки). Второй снимок — сразу после нажатия кнопки проверки.",
      screenshots: [
        p("03_after_10_clicks_1280x800.png"),
        p("04_after_check_1280x800.png"),
      ],
    },
  },
  {
    briefId: "click_s1_10clicks_to_check_visual_720",
    role: "visual_critic",
    viewport: "1280x720",
    passport: {
      screenId: "click_s1_10clicks_and_after_check_720",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Оценить состояние после 10 отметок и экран разбора после проверки на компактном экране ноутбука 1280x720.",
      usageContext:
        "Разрешение 1280x720. Первый снимок — после 10 отметок до проверки, второй — после нажатия кнопки проверки.",
      screenshots: [
        p("03_after_10_clicks_1280x720.png"),
        p("04_after_check_1280x720.png"),
      ],
    },
  },
  {
    briefId: "click_s1_active_clicking_wildcard_800",
    role: "wildcard",
    viewport: "1280x800",
    passport: {
      screenId: "click_s1_active_clicking_3_to_10_800",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Последовательно отмечать кости кисти от 3-й до 10-й отметки, удерживая в поле зрения прогресс и оставшиеся структуры.",
      usageContext:
        "Сравнение процесса выполнения: первый снимок — после 3 отметок, второй снимок — после 10 отметок (до проверки).",
      screenshots: [
        p("02_after_few_clicks_1280x800.png"),
        p("03_after_10_clicks_1280x800.png"),
      ],
    },
  },
  {
    briefId: "click_s1_post_check_methodist_both",
    role: "methodist",
    viewport: "1280x800_and_1280x720",
    passport: {
      screenId: "click_s1_post_check_review",
      persona: STUDENT_PERSONA,
      primaryJob:
        "Осмысленно разобрать ошибки после проверки, сопоставить свои клики с эталонными анатомическими областями и понять итог попытки.",
      usageContext:
        "Экран разбора ответа сразу после проверки (первый снимок 1280x800, второй снимок 1280x720).",
      screenshots: [
        p("04_after_check_1280x800.png"),
        p("04_after_check_1280x720.png"),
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
validateFullCoverage(ALL_PNGS, built);

const outPath = path.join(AUDIT_DIR, "critic_briefs.json");
fs.writeFileSync(outPath, JSON.stringify(built, null, 2), "utf-8");
console.log(`Built ${built.length} validated blind critic briefs -> ${outPath}`);
