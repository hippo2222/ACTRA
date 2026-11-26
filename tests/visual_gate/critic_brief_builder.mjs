/**
 * Deterministic prompt builder for Zero-Context Blind Visual Critics (Principles P2 & P3).
 *
 * Enforces strict isolation: prompts accept ONLY a teleological JTBD Passport and
 * screenshot paths. Any leakage of code diffs, CSS selectors, filenames, or fix lists
 * throws a validation error so the coding agent cannot steer the auditor.
 */

const FORBIDDEN_LEAK_PATTERNS = [
  { name: "file_extension", regex: /\.(js|mjs|ts|tsx|css|html|py)\b/i },
  { name: "diff_or_patch", regex: /\b(git diff|патч|исправлено|фикс|до и после правок)\b/i },
  { name: "selector_syntax", regex: /(?:^|\s)[.#][a-zA-Z_-][a-zA-Z0-9_-]{2,}/ },
  { name: "leading_check_directive", regex: /(проверь,\s*что|убедись,\s*что|должно быть исправлено)/i },
];

export const CRITIC_ROLES = {
  student: {
    id: "student",
    title: "Самообучающийся ученик / студент",
    lens:
      "Ты используешь платформу для изучения учебников и конспектов. Оценивай понятность интерфейса с первого взгляда, ясность формулировки задания, логическую связь между инструкцией, вводом ответа и разбором ошибок.",
  },
  methodist: {
    id: "methodist",
    title: "Методист и эргономист самообучения",
    lens:
      "Ты оцениваешь дидактическую чистоту и когнитивную нагрузку экрана: не мешают ли лишние блоки, повторы и устаревшие подсказки усваивать материал при первом и десятом прохождении, оправдана ли площадь каждой панели.",
  },
  visual_critic: {
    id: "visual_critic",
    title: "Визуальный критик и дизайнер иерархии",
    lens:
      "Ты оцениваешь типографическую иерархию (число кеглей и весов на экране), близость связанных элементов (Proximity), соотношение сигнала и шума (SNR), семантику цветов, вложенность рамок и баланс пустого пространства.",
  },
  wildcard: {
    id: "wildcard",
    title: "Непредвзятый живой критик (Zero-Rails Gut Check)",
    lens:
      "Забудь про технические критерии. Посмотри свежим человеческим взглядом: куда падает взгляд, не режет ли глаз разброс текстов и лишние надписи, что ощущается нелепо, перегруженно или сбивает с толку.",
  },
};

export function validatePassport(passport) {
  if (!passport || typeof passport !== "object") {
    throw new Error("JTBD Passport must be a non-null object.");
  }
  const requiredFields = ["screenId", "persona", "primaryJob", "usageContext"];
  for (const field of requiredFields) {
    const val = passport[field];
    if (typeof val !== "string" || val.trim().length < 3) {
      throw new Error(`JTBD Passport field "${field}" must be a non-empty descriptive string.`);
    }
    for (const rule of FORBIDDEN_LEAK_PATTERNS) {
      if (rule.regex.test(val)) {
        throw new Error(
          `Zero-Context leak blocked in passport.${field} (matched ${rule.name}): "${val}"`
        );
      }
    }
  }
  if (!Array.isArray(passport.screenshots) || passport.screenshots.length === 0) {
    throw new Error("JTBD Passport must include at least one rendered screenshot path.");
  }
  for (const p of passport.screenshots) {
    if (typeof p !== "string" || !/\.(png|jpg|jpeg|webp)$/i.test(p.trim())) {
      throw new Error(`Invalid screenshot path in JTBD Passport: "${p}"`);
    }
  }
  if (passport.crops != null) {
    if (!Array.isArray(passport.crops)) {
      throw new Error("JTBD Passport field \"crops\" must be an array when provided.");
    }
    for (const c of passport.crops) {
      if (typeof c !== "string" || !/\.(png|jpg|jpeg|webp)$/i.test(c.trim())) {
        throw new Error(`Invalid crop path in JTBD Passport: "${c}"`);
      }
    }
  }
}

export function validateFullCoverage(allPngPaths, briefs) {
  const covered = new Set();
  for (const b of briefs || []) {
    for (const s of b.screenshots || []) {
      covered.add(String(s).replace(/\\/g, "/"));
    }
  }
  const missing = (allPngPaths || [])
    .map((p) => String(p).replace(/\\/g, "/"))
    .filter((p) => /_720\.png$/i.test(p) && !covered.has(p));
  if (missing.length > 0) {
    throw new Error(`Incomplete blind-critic coverage: missing 720p screenshots: ${missing.join(", ")}`);
  }
}

export function buildCriticBrief({ passport, role = "wildcard", minFindings = 0 }) {
  validatePassport(passport);
  const roleSpec = CRITIC_ROLES[role];
  if (!roleSpec) {
    throw new Error(`Unknown critic role "${role}". Allowed: ${Object.keys(CRITIC_ROLES).join(", ")}`);
  }

  const allImages = [
    ...passport.screenshots.map((p, idx) => `${idx + 1}. ${p}`),
    ...(Array.isArray(passport.crops)
      ? passport.crops.map((p, idx) => `${passport.screenshots.length + idx + 1}. [1:1 крупный план] ${p}`)
      : []),
  ];
  const screenshotList = allImages.join("\n");
  const quotaNote =
    minFindings > 0
      ? `Выпиши **не менее ${minFindings}** конкретных проблем с честной критичностью (\`Blocker\` | \`Major\` | \`Minor\`).`
      : `Искусственной квоты нет: если экран действительно чист и понятен — верни пустой массив \`findings: []\`; если есть реальный брак, путаница или визуальный шум — назови каждую проблему прямо (\`Blocker\` | \`Major\` | \`Minor\`).`;

  return [
    `Ты — независимый слепой UI/UX-аудитор без контекста разработки.`,
    `Твоя роль: **${roleSpec.title}** (` + "`" + `${roleSpec.id}` + "`" + `).`,
    `${roleSpec.lens}`,
    ``,
    `### Входные артефакты`,
    `Открой ТОЛЬКО перечисленные скриншоты и 1:1 кропы через ` + "`read_file`" + ` (не читай код и файлы проекта):`,
    screenshotList,
    ``,
    `### Контекст пользователя`,
    `- **Экран:** ${passport.screenId}`,
    `- **Кто перед экраном:** ${passport.persona}`,
    `- **Цель пользователя:** ${passport.primaryJob}`,
    `- **Ситуация:** ${passport.usageContext}`,
    ``,
    `### Протокол живого прохождения (Describe & Walk Through -> Verdict)`,
    `Не заполняй бюрократические анкеты. Посмотри на экран как живой человек, которому нужно прямо сейчас им воспользоваться:`,
    ``,
    `**ШАГ 1 — Первое впечатление и проживание сценария от первого лица:**`,
    `1. **Фокус внимания:** что притягивает взгляд 1-м, 2-м и 3-м, и что экран предлагает сделать или сообщает своими словами?`,
    `2. **Визуальная физика (взгляд за 3 секунды):** что сразу режет глаз как брак вёрстки или визуальный мусор (просвечивающие сквозь плашки тексты, обрезанные на «...» варианты, наезды на рамки, гроздья конкурирующих иконок подряд, пустые панели)?`,
    `3. **Попытка реально пройти экран:** прочитай условие, попробуй глазами сравнить доступные варианты целиком, без догадок расшифровать каждый цветной бейдж/маркер/исправление (почему элемент выделен именно этим цветом, на 100% ли зачтён ответ) и дойти до кнопки внизу. Где ты споткнулся, не увидел полного текста или вынужден угадывать смысл?`,
    ``,
    `**ШАГ 2 — Честные замечания (Adversarial Findings):**`,
    `Дежурные похвалы запрещены. ${quotaNote}`,
    `- **Blocker:** явный визуальный брак (просвечивающие слои, наезд/обрезка текста), противоречие статуса и действия, невозможность полноценно прочитать/выполнить задание.`,
    `- **Major:** нельзя сравнить варианты без тултипов, непонятен смысл цветной метки/легенды, цвет бейджа скрывает важную оговорку (например опечатку), визуальный шум из дублирующих иконок/панелей.`,
    `- **Minor:** мелкие шероховатости ритма и отступов.`,
    ``,
    `Верни ответ в конце в виде валидного JSON-блока ` + "```json ... ```" + ` следующей структуры:`,
    "```json",
    JSON.stringify(
      {
        screenId: passport.screenId,
        role: roleSpec.id,
        observations: {
          eyeOrder: ["1st", "2nd", "3rd"],
          screenRequestInOwnWords: "...",
          visualPhysicsNotes: "...",
          walkthroughFriction: ["..."],
        },
        findings: [
          {
            id: "finding_1",
            severity: "Major",
            zone: "область экрана или скриншот",
            issue: "точное описание дефекта человеческим языком",
            whyItHurtsJTBD: "почему мешает пользователю",
          },
        ],
      },
      null,
      2
    ),
    "```",
  ].join("\n");
}

export function buildPanelBriefs(passport, roles = ["visual_critic", "student", "wildcard"]) {
  return roles.map((role) => ({
    role,
    prompt: buildCriticBrief({ passport, role }),
  }));
}
