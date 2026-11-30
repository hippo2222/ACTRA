const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { DEFAULT_BASE_URL } = require("./browser_smoke_helpers");

const VIEWPORTS = [1920, 1440, 1280, 1024, 900, 800, 768, 767, 640, 480];
const EXPECTED_BADGE_COUNTS = {
  seq_draft: 2,
  seq_clean: 1,
  image_draft: 2,
  error_draft: 3,
  archived_draft: 3,
};
const EXPECTED_ACTION_COUNTS = {
  seq_draft: 4,
  seq_clean: 4,
  image_draft: 4,
  error_draft: 4,
  archived_draft: 2,
};
const TASKS = [
  { id: "seq_draft", name: "Группы и центры окостенения", type: "sequence_assembly" },
  { id: "seq_clean", name: "Последовательность без черновика", type: "sequence_assembly" },
  { id: "image_draft", name: "Подписи на рисунке с черновиком", type: "image_labeling" },
  { id: "error_draft", name: "Клики с ошибками и черновиком", type: "click", subtype: "error_detection" },
  { id: "archived_draft", name: "Архивное задание с черновиком", type: "sequence_assembly" },
];

function parseArgs(argv = process.argv.slice(2)) {
  const out = {
    baseUrl: DEFAULT_BASE_URL,
    headless: true,
    reportDir: path.resolve(process.cwd(), "reports", "editor_dashboard_card_layout_audit"),
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token) continue;
    if (token === "--base-url" && argv[i + 1]) {
      out.baseUrl = argv[i + 1];
      i += 1;
      continue;
    }
    if (token.startsWith("--base-url=")) {
      out.baseUrl = token.slice("--base-url=".length);
      continue;
    }
    if (token === "--headed") {
      out.headless = false;
      continue;
    }
    if (token === "--report-dir" && argv[i + 1]) {
      out.reportDir = path.resolve(process.cwd(), argv[i + 1]);
      i += 1;
      continue;
    }
    if (token.startsWith("--report-dir=")) {
      out.reportDir = path.resolve(process.cwd(), token.slice("--report-dir=".length));
    }
  }

  return out;
}

function buildCatalog() {
  return {
    ok: true,
    modules: [
      {
        id: "m1",
        name: "Модуль аудита",
        topics: [
          {
            id: "t1",
            name: "Тема аудита",
            tasks: TASKS.map((task) => ({
              ...task,
              created_at: "2026-11-29T10:00:00Z",
              updated_at: "2026-11-29T10:05:00Z",
            })),
          },
        ],
      },
    ],
  };
}

async function registerAuditUser(context, baseUrl) {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const password = `Audit-${suffix}-x9`;
  const response = await context.request.post(`${baseUrl.replace(/\/$/, "")}/api/auth/register`, {
    data: {
      name: "Dashboard Layout Audit",
      login: `la_${suffix}`,
      email: `layout-audit-${suffix}@example.test`,
      password,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok() || !payload.ok || !payload.user || !payload.user.user_id) {
    throw new Error(`audit_auth_failed:${response.status()}:${payload.error || "invalid_response"}`);
  }
  return { userId: payload.user.user_id, password };
}

async function settleLayout(page) {
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
}

async function measureCards(page) {
  return page.evaluate(() => {
    const rect = (element) => {
      const value = element.getBoundingClientRect();
      return {
        left: value.left,
        right: value.right,
        top: value.top,
        bottom: value.bottom,
        width: value.width,
        height: value.height,
      };
    };
    const overlapArea = (first, second) => (
      Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left))
      * Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top))
    );

    return Array.from(document.querySelectorAll("article.editor-task-card")).map((card) => {
      const cardRect = rect(card);
      const footer = card.querySelector(".editor-task-card-footer");
      const actionContainer = card.querySelector(".editor-task-card-actions");
      const badgeElements = Array.from(card.querySelectorAll(".editor-task-card-badge"));
      const actionElements = Array.from(
        card.querySelectorAll(".editor-task-card-actions button, .editor-task-card-actions input")
      );
      const badges = badgeElements.map(rect);
      const actions = actionElements.map(rect);
      const protectedElements = [
        card.querySelector(".editor-task-card-title"),
        card.querySelector(".editor-task-card-meta"),
        card.querySelector(".editor-task-card-date"),
      ].filter(Boolean);
      const protectedRects = protectedElements.map(rect);
      const overlaps = [];
      let maxOverlap = 0;

      actions.forEach((action, actionIndex) => {
        protectedRects.forEach((protectedRect, protectedIndex) => {
          const area = overlapArea(action, protectedRect);
          if (area > 0.5) {
            overlaps.push({ actionIndex, protectedIndex, area });
            maxOverlap = Math.max(maxOverlap, area);
          }
        });
      });

      const badgeTitleOverlaps = badges.reduce((count, badge) => {
        const title = card.querySelector(".editor-task-card-title");
        return count + (title && overlapArea(badge, rect(title)) > 0.5 ? 1 : 0);
      }, 0);

      const outOfBounds = actions
        .map((action, index) => ({ action, index }))
        .filter(({ action }) => (
          action.left < cardRect.left - 0.5
          || action.right > cardRect.right + 0.5
          || action.top < cardRect.top - 0.5
          || action.bottom > cardRect.bottom + 0.5
        ))
        .map(({ index }) => index);

      const footerRect = footer ? rect(footer) : null;
      const actionContainerRect = actionContainer ? rect(actionContainer) : null;
      const actionsInFooter = Boolean(footer && actionContainer && footer.contains(actionContainer));
      const actionsOutsideFooter = Boolean(
        footerRect
        && actionContainerRect
        && (
          actionContainerRect.left < footerRect.left - 0.5
          || actionContainerRect.right > footerRect.right + 0.5
          || actionContainerRect.top < footerRect.top - 0.5
          || actionContainerRect.bottom > footerRect.bottom + 0.5
        )
      );

      return {
        id: card.dataset.taskId.split(":").pop(),
        cardWidth: cardRect.width,
        badgesHeight: badgeElements.length ? Math.max(...badges.map((badge) => badge.bottom)) - Math.min(...badges.map((badge) => badge.top)) : 0,
        footerHeight: footerRect ? footerRect.height : 0,
        badgeCount: badgeElements.length,
        actionCount: actionElements.length,
        actionsInFooter,
        actionsOutsideFooter: actionsOutsideFooter ? 1 : 0,
        badgeTitleOverlapCount: badgeTitleOverlaps,
        overlapCount: overlaps.length,
        maxOverlap,
        outOfBoundsCount: outOfBounds.length,
        cardOverflowX: Math.max(0, card.scrollWidth - card.clientWidth),
        cardOverflowY: Math.max(0, card.scrollHeight - card.clientHeight),
        documentOverflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      };
    });
  });
}

async function main() {
  const options = parseArgs();
  const reportDir = options.reportDir;
  fs.mkdirSync(reportDir, { recursive: true });

  const browser = await chromium.launch({ headless: options.headless });
  let context;
  let auditUser;
  try {
    context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(() => {
      localStorage.setItem("actra_onboarding_disabled_v1", "1");
      localStorage.setItem("actra_onboarding_first_run_prompt_seen_v1", "1");
      window.__EDITOR_DASHBOARD_SUPPRESS_IMPORT_MANAGER_WARNING__ = true;
    });
    auditUser = await registerAuditUser(context, options.baseUrl);

    const catalog = buildCatalog();
    await context.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      let payload = { ok: true };
      if (url.pathname === "/api/auth/me") {
        payload = { ok: true, authenticated: true, user: { user_id: "audit-user" } };
      } else if (url.pathname === "/api/editor/catalog") {
        payload = catalog;
      } else if (url.pathname === "/api/workspace-limits/summary") {
        payload = {
          ok: true,
          plan: "free",
          tasks: {
            personal_count: TASKS.length,
            personal_limit: 100,
            remaining_personal: 100 - TASKS.length,
            archived_count: 1,
            archived_items: [{ id: "m1/t1/archived_draft" }],
          },
        };
      } else if (url.pathname === "/api/ui/settings") {
        payload = { ok: true, settings: { onboarding: { disabled: true, firstRunPromptSeen: true } } };
      } else if (url.pathname === "/api/editor/preview-session/active") {
        payload = { ok: true, active: false };
      } else if (url.pathname === "/api/complexes" || url.pathname === "/api/theories") {
        payload = { ok: true, items: [] };
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    const page = await context.newPage();
    await page.goto(`${options.baseUrl.replace(/\/$/, "")}/editor?module=m1&topic=t1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForFunction(() => window.dashboard && window.dashboard.catalog.length > 0);
    await page.evaluate((taskIds) => {
      for (const id of taskIds) {
        localStorage.setItem(`task_draft_m1_t1_${id}`, JSON.stringify({
          moduleId: "m1",
          topicId: "t1",
          taskId: id,
          ownerUserId: "audit-user",
          timestamp: Date.now(),
          data: {},
        }));
      }
      window.dashboard.renderGrid();
    }, ["seq_draft", "image_draft", "error_draft", "archived_draft"]);
    await settleLayout(page);

    const results = [];
    for (const width of VIEWPORTS) {
      await page.setViewportSize({ width, height: 900 });
      await settleLayout(page);
      const cards = await measureCards(page);
      const result = {
        width,
        cardCount: cards.length,
        overlapCount: cards.reduce((sum, card) => sum + card.overlapCount, 0),
        maxOverlap: Math.max(0, ...cards.map((card) => card.maxOverlap)),
        badgeTitleOverlapCount: cards.reduce((sum, card) => sum + card.badgeTitleOverlapCount, 0),
        actionsOutsideFooterCount: cards.reduce((sum, card) => sum + card.actionsOutsideFooter, 0),
        outOfBoundsCount: cards.reduce((sum, card) => sum + card.outOfBoundsCount, 0),
        maxCardOverflowX: Math.max(0, ...cards.map((card) => card.cardOverflowX)),
        maxCardOverflowY: Math.max(0, ...cards.map((card) => card.cardOverflowY)),
        maxDocumentOverflowX: Math.max(0, ...cards.map((card) => card.documentOverflowX)),
        cards,
      };
      result.passed = result.cardCount === TASKS.length
        && cards.every((card) => (
          EXPECTED_BADGE_COUNTS[card.id] === card.badgeCount
          && EXPECTED_ACTION_COUNTS[card.id] === card.actionCount
          && card.actionsInFooter
        ))
        && result.overlapCount === 0
        && result.badgeTitleOverlapCount === 0
        && result.actionsOutsideFooterCount === 0
        && result.outOfBoundsCount === 0
        && result.maxCardOverflowX === 0
        && result.maxCardOverflowY === 0;
      results.push(result);

      if ([1024, 900, 800, 768, 1440].includes(width)) {
        result.screenshot = path.join(reportDir, `dashboard-card-layout-${width}.png`);
        await page.screenshot({
          path: result.screenshot,
          fullPage: true,
          animations: "disabled",
        });
      }
    }

    for (const height of [720, 800]) {
      await page.setViewportSize({ width: 1280, height });
      await settleLayout(page);
      const cards = await measureCards(page);
      const screenshot = path.join(reportDir, `dashboard-card-layout-1280x${height}.png`);
      const result = {
        width: 1280,
        height,
        cardCount: cards.length,
        overlapCount: cards.reduce((sum, card) => sum + card.overlapCount, 0),
        maxOverlap: Math.max(0, ...cards.map((card) => card.maxOverlap)),
        badgeTitleOverlapCount: cards.reduce((sum, card) => sum + card.badgeTitleOverlapCount, 0),
        actionsOutsideFooterCount: cards.reduce((sum, card) => sum + card.actionsOutsideFooter, 0),
        outOfBoundsCount: cards.reduce((sum, card) => sum + card.outOfBoundsCount, 0),
        maxCardOverflowX: Math.max(0, ...cards.map((card) => card.cardOverflowX)),
        maxCardOverflowY: Math.max(0, ...cards.map((card) => card.cardOverflowY)),
        maxDocumentOverflowX: Math.max(0, ...cards.map((card) => card.documentOverflowX)),
        cards,
        screenshot,
      };
      result.passed = result.cardCount === TASKS.length
        && cards.every((card) => (
          EXPECTED_BADGE_COUNTS[card.id] === card.badgeCount
          && EXPECTED_ACTION_COUNTS[card.id] === card.actionCount
          && card.actionsInFooter
        ))
        && result.overlapCount === 0
        && result.badgeTitleOverlapCount === 0
        && result.actionsOutsideFooterCount === 0
        && result.outOfBoundsCount === 0
        && result.maxCardOverflowX === 0
        && result.maxCardOverflowY === 0;
      results.push(result);
      await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
    }

    const { runWholeRootSensors } = await import(pathToFileURL(
      path.resolve(process.cwd(), "tests", "visual_gate", "whole_root_sensors.mjs")
    ).href);
    const sensorReport = await runWholeRootSensors(page, {
      rootSelector: '[data-onboarding-target="editor-task-grid"]',
      toolbarSelector: '[data-editor-toolbar]',
      maxFontSizesPerPanel: 3,
    });
    await page.locator('[data-action="play-task"]').first().focus();
    await page.waitForTimeout(200);
    const focusSelectionOpacity = await page.evaluate(() => {
      const card = document.activeElement?.closest?.("article.editor-task-card");
      return card ? window.getComputedStyle(card.querySelector(".editor-task-card-selection")).opacity : null;
    });
    const focusDebug = await page.evaluate(() => {
      const active = document.activeElement;
      const card = active?.closest?.("article.editor-task-card");
      return {
        activeTag: active?.tagName || null,
        activeAction: active?.getAttribute?.("data-action") || null,
        cardFound: Boolean(card),
        cardMatchesFocusWithin: Boolean(card?.matches(":focus-within")),
      };
    });
    const accessibleActionLabelsPassed = await page.locator(".editor-task-card-actions button, .editor-task-card-actions input").evaluateAll(
      (elements) => elements.every((element) => Boolean(element.getAttribute("aria-label")))
    );

    const summary = {
      baseUrl: options.baseUrl,
      generatedAt: new Date().toISOString(),
      passed: results.every((result) => result.passed)
        && sensorReport.passed
        && focusSelectionOpacity === "1"
        && accessibleActionLabelsPassed,
      sensorReport,
      focusSelectionOpacity,
      focusDebug,
      accessibleActionLabelsPassed,
      results,
    };
    fs.writeFileSync(path.join(reportDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.passed) process.exitCode = 1;
  } finally {
    if (context && auditUser) {
      try {
        const cleanup = await context.request.post(`${options.baseUrl.replace(/\/$/, "")}/api/users/delete`, {
          data: { verification_password: auditUser.password },
        });
        if (!cleanup.ok()) {
          console.error(`audit_user_cleanup_failed:${auditUser.userId}:${cleanup.status()}`);
        }
      } catch (error) {
        console.error(`audit_user_cleanup_failed:${auditUser.userId}:${error.message}`);
      }
    }
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
