import { describe, expect, it } from "vitest";
import { buildCriticBrief, buildPanelBriefs, validatePassport } from "./visual_gate/critic_brief_builder.mjs";
import { computeGateVerdict, extractCriticReport, formatRegistryMarkdown } from "./visual_gate/verdict.mjs";

const SAMPLE_PASSPORT = {
  screenId: "sequence_single_level_after",
  persona: "Студент-медик, проходящий тренировочный комплекс из конспекта по компьютерной томографии",
  primaryJob: "Понять, какие этапы алгоритма расставлены верно, а какие нет, и увидеть правильную последовательность",
  usageContext: "Экран после нажатия кнопки проверки результата при ширине окна 1280x720",
  screenshots: [
    "artifacts/visual_gate/seq_before_720.png",
    "artifacts/visual_gate/seq_after_720.png",
  ],
};

describe("visual_gate critic_brief_builder (P2 & P3)", () => {
  it("builds a zero-context Describe-First prompt without diff or selector hints", () => {
    const brief = buildCriticBrief({ passport: SAMPLE_PASSPORT, role: "wildcard" });
    expect(brief).toContain("ШАГ 1 — Первое впечатление и проживание сценария от первого лица");
    expect(brief).toContain("Визуальная физика");
    expect(brief).toContain("Попытка реально пройти экран");
    expect(brief).toContain(SAMPLE_PASSPORT.primaryJob);
    expect(brief).not.toContain("git diff");
  });

  it("blocks leaks of filenames, CSS selectors, or fix-verification wording", () => {
    expect(() =>
      validatePassport({
        ...SAMPLE_PASSPORT,
        usageContext: "Проверь, что .seq-level-index больше не красный в SequenceUI.web.js",
      })
    ).toThrow(/Zero-Context leak blocked/);

    expect(() =>
      buildCriticBrief({
        passport: {
          ...SAMPLE_PASSPORT,
          primaryJob: "Убедись, что исправлено выравнивание",
        },
      })
    ).toThrow(/Zero-Context leak blocked/);
  });

  it("generates briefs for multiple distinct panel roles", () => {
    const panel = buildPanelBriefs(SAMPLE_PASSPORT, ["visual_critic", "student", "wildcard"]);
    expect(panel).toHaveLength(3);
    expect(panel.map((p) => p.role)).toEqual(["visual_critic", "student", "wildcard"]);
  });
});

describe("visual_gate computable verdict (P4 & P5)", () => {
  const validCriticRaw = [
    "Наблюдения: внимание падает на тулбар и слоты.",
    "```json",
    JSON.stringify({
      screenId: "sequence_single_level_after",
      role: "wildcard",
      observations: {
        eyeOrder: ["Красная кнопка НЕВЕРНО", "Промпт вверху", "Красные слоты"],
        screenRequestInOwnWords: "Показывает какие шаги расставлены неверно",
        repeatedSignals: ["Инструкция перетаскивания повторяется слева и справа"],
        distinctTextStylesCount: 4,
        textStyleNotes: "Заголовок, туториал, статус, элементы",
        unneededOn10thSessionOrAfterSubmit: ["Пустая панель справа с 0 доступных элементов"],
      },
      findings: [
        {
          id: "c1",
          severity: "Major",
          zone: "правый сайдбар",
          issue: "Пустая панель справа занимает ~25% экрана после завершения",
          whyItHurtsJTBD: "Отвлекает от разбора результата",
        },
      ],
    }),
    "```",
  ].join("\n");

  it("extracts structured critic report and fails verdict on unresolved Major/Blocker findings", () => {
    const parsed = extractCriticReport(validCriticRaw);
    const verdict = computeGateVerdict({
      runs: [
        {
          screenId: "sequence_single_level_after",
          viewport: "1280x720",
          sensorReport: {
            passed: false,
            findings: [
              {
                id: "sensor:prompt_mixed_with_ui_tutorial",
                sensor: "prompt_tutorial_mixing",
                severity: "Major",
                zone: "primary_prompt",
                message: "Prompt mixes learning text and UI tutorial",
              },
            ],
          },
          criticReports: [parsed],
          resolutions: {},
        },
      ],
      uncoveredScope: ["Тёмная тема не проверялась в этом запуске"],
    });

    expect(verdict.status).toBe("FAIL");
    expect(verdict.summary.openBlockingCount).toBe(2);
    const md = formatRegistryMarkdown(verdict);
    expect(md).toContain("## Не покрыто гейтом");
    expect(md).toContain("Тёмная тема не проверялась");
  });

  it("fails verdict on P5 violation if uncoveredScope is missing or empty", () => {
    const verdict = computeGateVerdict({
      runs: [
        {
          screenId: "s",
          viewport: "1280x720",
          sensorReport: { passed: true, findings: [] },
          criticReports: [
            {
              role: "student",
              observations: {
                eyeOrder: ["1", "2", "3"],
                screenRequestInOwnWords: "Решить задачу",
              },
              findings: [{ id: "m1", severity: "Minor", zone: "top", issue: "Мелкий отступ", whyItHurtsJTBD: "-" }],
            },
          ],
          resolutions: {},
        },
      ],
      uncoveredScope: [],
    });

    expect(verdict.status).toBe("FAIL");
    expect(verdict.summary.protocolViolationCount).toBe(1);
  });

  it("passes verdict only when all Blocker/Major findings are explicitly resolved and uncoveredScope is provided", () => {
    const parsed = extractCriticReport(validCriticRaw);
    const verdict = computeGateVerdict({
      runs: [
        {
          screenId: "sequence_single_level_after",
          viewport: "1280x720",
          sensorReport: { passed: true, findings: [] },
          criticReports: [parsed],
          resolutions: {
            "sequence_single_level_after:wildcard:c1": {
              status: "accepted_by_user",
              note: "Принято как допустимое поведение по согласованию",
            },
          },
        },
      ],
      uncoveredScope: ["Мобильные разрешения < 1024px не проверялись"],
    });

    expect(verdict.status).toBe("PASS");
    expect(verdict.summary.openBlockingCount).toBe(0);
  });
});
