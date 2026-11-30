/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import "../frontend/Editor/dashboard.js";

function setupDomSkeleton() {
  document.body.innerHTML = `
    <aside id="editor-sidebar">
      <div class="h-16"></div>
      <div class="flex-1">
        <div id="editor-workspace-shortcuts" class="px-4 mb-4"></div>
        <div class="flex flex-col"></div>
      </div>
    </aside>
    <div id="sidebar-resizer"></div>
    <div id="sidebar-blur-overlay"></div>
    <div id="sidebar-delete-modal"></div>

    <main>
      <div id="editor-preview-banner-container"></div>
      <div class="grid"></div>
    </main>

    <header>
      <div class="flex items-center gap-3"></div>
      <nav id="header-breadcrumbs"></nav>
      <div class="editor-header-actions">
        <input id="editor-search-input" />
        <button id="editor-author-note-filter" type="button" aria-pressed="false">
          <span class="material-symbols-outlined">flag</span>
          <span id="editor-author-note-filter-count" class="hidden">0</span>
        </button>
        <div data-role="sort-controller">
          <button data-role="sort-toggle" type="button"></button>
          <div data-role="sort-menu" class="hidden">
            <button data-sort-option="alphabet" type="button"><span data-role="sort-check"></span></button>
            <button data-sort-option="date" type="button"><span data-role="sort-check"></span></button>
            <button data-sort-option="type" type="button"><span data-role="sort-check"></span></button>
          </div>
          <span data-role="sort-label"></span>
        </div>
      </div>
    </header>

    <button data-role="create-task-card" type="button"></button>
    <button data-role="return-main" type="button"></button>
    <button data-role="open-recovery-center" type="button"></button>
    <button data-role="close-recovery-center" type="button"></button>

    <div id="create-task-modal" class="hidden"><div class="bg-surface-1"></div></div>
    <div id="create-module-modal" class="hidden"><div class="bg-surface-1"></div></div>
    <div id="create-topic-modal" class="hidden"><div class="bg-surface-1"></div></div>
    <div id="topic-theory-modal" class="hidden"><div class="bg-surface-1"></div></div>
    <div id="import-modal" class="hidden"><div class="bg-surface-1"></div></div>
    <div id="recovery-center-modal" class="hidden"><div id="recovery-center-content"></div></div>
    <div id="toast-container"></div>
  `;
}

describe("EditorDashboard Author Notes (Phase 3)", () => {
  let dashboard;

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    window.__EDITOR_DASHBOARD_SUPPRESS_IMPORT_MANAGER_WARNING__ = true;
    delete window.__EDITOR_ROUTE_STATE__;
    setupDomSkeleton();
    window.dashboard = undefined;

    global.fetch = vi.fn((url) => {
      if (url === "/api/editor/catalog") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            modules: [],
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      });
    });

    document.dispatchEvent(new Event("DOMContentLoaded"));
    await Promise.resolve();
    await Promise.resolve();
    dashboard = window.dashboard;
  });

  afterEach(() => {
    delete window.__EDITOR_DASHBOARD_SUPPRESS_IMPORT_MANAGER_WARNING__;
    vi.restoreAllMocks();
  });

  describe("hasTaskAuthorNote and getTaskAuthorNoteText", () => {
    it("returns true for open author note and false for resolved note", () => {
      const taskWithOpenNote = {
        id: "task-1",
        author_note: {
          text: "Fix question wording",
          status: "open",
        },
      };

      const taskWithResolvedNote = {
        id: "task-2",
        author_note: {
          text: "Already fixed",
          status: "resolved",
        },
      };

      const taskWithoutNote = {
        id: "task-3",
        author_note: null,
      };

      expect(dashboard.hasTaskAuthorNote(taskWithOpenNote)).toBe(true);
      expect(dashboard.getTaskAuthorNoteText(taskWithOpenNote)).toBe("Fix question wording");

      expect(dashboard.hasTaskAuthorNote(taskWithResolvedNote)).toBe(false);
      expect(dashboard.hasTaskAuthorNote(taskWithoutNote)).toBe(false);
      expect(dashboard.hasTaskAuthorNote(null)).toBe(false);
    });

    it("checks author_note in metadata or meta fallback", () => {
      const taskWithMetadataNote = {
        id: "task-4",
        metadata: {
          author_note: { text: "Note in metadata", status: "open" },
        },
      };

      expect(dashboard.hasTaskAuthorNote(taskWithMetadataNote)).toBe(true);
      expect(dashboard.getTaskAuthorNoteText(taskWithMetadataNote)).toBe("Note in metadata");
    });
  });

  describe("createTaskCard badge rendering (flags only, concise)", () => {
    it("renders flag icon badge with tooltip and NO textual label when task has author note", () => {
      const task = {
        id: "task-1",
        name: "Test task with note",
        type: "test",
        moduleId: "mod1",
        topicId: "top1",
        created_at: "2026-11-09T10:00:00Z",
        author_note: {
          text: "Correct option B typo",
          status: "open",
        },
      };

      const card = dashboard.createTaskCard(task, { animateEntrance: false });

      // Find all flag icons on the card
      const flagElements = Array.from(card.querySelectorAll(".material-symbols-outlined")).filter(
        (el) => el.textContent.trim() === "flag"
      );
      expect(flagElements.length).toBe(1);

      const flagBadge = flagElements[0].parentElement;
      expect(flagBadge.getAttribute("title")).toContain("Correct option B typo");

      // Verify that badge does NOT contain redundant text labels like "Заметка" or "Требует внимания"
      expect(flagBadge.textContent.trim()).toBe("flag");
    });

    it("does not render flag icon when task has no author note", () => {
      const task = {
        id: "task-2",
        name: "Test task without note",
        type: "test",
        moduleId: "mod1",
        topicId: "top1",
        created_at: "2026-11-09T10:00:00Z",
        author_note: null,
      };

      const card = dashboard.createTaskCard(task, { animateEntrance: false });
      const flagElements = Array.from(card.querySelectorAll(".material-symbols-outlined")).filter(
        (el) => el.textContent.trim() === "flag"
      );
      expect(flagElements.length).toBe(0);
    });
  });

  describe("Filtering tasks by author note", () => {
    it("filters grid to only tasks with author notes when filter is active", async () => {
      const tasks = [
        {
          id: "t1",
          name: "Task One (with note)",
          type: "test",
          moduleId: "m1",
          topicId: "top1",
          created_at: "2026-11-09T10:00:00Z",
          author_note: { text: "Note on t1", status: "open" },
        },
        {
          id: "t2",
          name: "Task Two (clean)",
          type: "test",
          moduleId: "m1",
          topicId: "top1",
          created_at: "2026-11-09T10:00:00Z",
          author_note: null,
        },
        {
          id: "t3",
          name: "Task Three (with note)",
          type: "click",
          moduleId: "m1",
          topicId: "top1",
          created_at: "2026-11-09T10:00:00Z",
          author_note: { text: "Note on t3", status: "open" },
        },
      ];

      dashboard.catalog = [
        {
          id: "m1",
          name: "Module 1",
          topics: [
            {
              id: "top1",
              name: "Topic 1",
              tasks: tasks,
            },
          ],
        },
      ];

      // Initial render: all 3 tasks present
      dashboard.renderGrid();
      const grid = document.querySelector("main .grid");
      expect(grid.querySelectorAll(".task-card").length).toBe(3);

      // Filter button should display count = 2
      const filterBtn = document.getElementById("editor-author-note-filter");
      const countEl = document.getElementById("editor-author-note-filter-count");
      expect(countEl.textContent).toBe("2");
      expect(countEl.classList.contains("hidden")).toBe(false);

      // Toggle filter on
      filterBtn.click();
      expect(dashboard.showAuthorNoteTasks).toBe(true);
      expect(filterBtn.getAttribute("aria-pressed")).toBe("true");

      // Grid now contains only 2 tasks
      const visibleCards = Array.from(grid.querySelectorAll(".task-card")).filter(
        (card) => !card.classList.contains("editor-task-card--filtering-out")
      );
      expect(visibleCards).toHaveLength(2);
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(grid.querySelectorAll(".task-card")).toHaveLength(2);

      // Toggle filter off
      filterBtn.click();
      expect(dashboard.showAuthorNoteTasks).toBe(false);
      expect(filterBtn.getAttribute("aria-pressed")).toBe("false");
      expect(grid.querySelectorAll(".task-card").length).toBe(3);
    });

    it("displays empty state card when author notes filter finds no matches", () => {
      dashboard.catalog = [
        {
          id: "m1",
          name: "Module 1",
          topics: [
            {
              id: "top1",
              name: "Topic 1",
              tasks: [
                {
                  id: "t1",
                  name: "No note task",
                  type: "test",
                  moduleId: "m1",
                  topicId: "top1",
                  author_note: null,
                },
              ],
            },
          ],
        },
      ];

      dashboard.showAuthorNoteTasks = true;
      const createTaskCard = document.querySelector('[data-role="create-task-card"]');
      dashboard.renderGrid();

      const grid = document.querySelector("main .grid");
      expect(grid.querySelectorAll(".task-card").length).toBe(0);
      expect(grid.textContent).toContain("Нет заданий с заметками автора");
      expect(grid.contains(createTaskCard)).toBe(false);
    });
  });

  describe("Re-render without flicker", () => {
    const buildCatalog = () => [
      {
        id: "m1",
        name: "Module 1",
        topics: [
          {
            id: "top1",
            name: "Topic 1",
            tasks: [
              {
                id: "t1",
                name: "Task One (with note)",
                type: "test",
                created_at: "2026-11-09T10:00:00Z",
                author_note: { text: "Note on t1", status: "open" },
              },
              {
                id: "t2",
                name: "Task Two (clean)",
                type: "test",
                created_at: "2026-11-09T10:00:00Z",
                author_note: null,
              },
              {
                id: "t3",
                name: "Task Three (with note)",
                type: "click",
                created_at: "2026-11-09T10:00:00Z",
                author_note: { text: "Note on t3", status: "open" },
              },
            ],
          },
        ],
      },
    ];

    it("keeps unchanged cards mounted across a grid refresh", () => {
      dashboard.catalog = buildCatalog();
      dashboard.renderGrid();
      const grid = document.querySelector("main .grid");
      const before = Object.fromEntries(
        Array.from(grid.querySelectorAll(".task-card")).map((card) => [card.dataset.taskId, card])
      );
      expect(grid.querySelectorAll(".task-card.animate-slide-up").length).toBe(3);

      dashboard.renderGrid();
      const after = Object.fromEntries(
        Array.from(grid.querySelectorAll(".task-card")).map((card) => [card.dataset.taskId, card])
      );
      expect(after["m1:top1:t1"]).toBe(before["m1:top1:t1"]);
      expect(after["m1:top1:t2"]).toBe(before["m1:top1:t2"]);
      expect(after["m1:top1:t3"]).toBe(before["m1:top1:t3"]);
    });

    it("preserves surviving cards and animates cards restored by a filter", async () => {
      dashboard.catalog = buildCatalog();
      dashboard.renderGrid();
      const grid = document.querySelector("main .grid");
      const filterBtn = document.getElementById("editor-author-note-filter");
      const before = Object.fromEntries(
        Array.from(grid.querySelectorAll(".task-card")).map((card) => [card.dataset.taskId, card])
      );

      filterBtn.click();
      const surviving = Array.from(grid.querySelectorAll(".task-card"));
      const visible = surviving.filter((card) => !card.classList.contains("editor-task-card--filtering-out"));
      expect(visible.length).toBe(2);
      visible.forEach((card) => {
        expect(card).toBe(before[card.dataset.taskId]);
      });

      await new Promise((resolve) => setTimeout(resolve, 200));

      filterBtn.click();
      const byId = Object.fromEntries(
        Array.from(grid.querySelectorAll(".task-card")).map((card) => [card.dataset.taskId, card])
      );
      expect(byId["m1:top1:t1"]).toBe(before["m1:top1:t1"]);
      expect(byId["m1:top1:t3"]).toBe(before["m1:top1:t3"]);
      expect(byId["m1:top1:t2"].classList.contains("animate-slide-up")).toBe(true);
    });

    it("keeps the breadcrumbs mounted when the author-note filter changes", () => {
      dashboard.catalog = buildCatalog();
      dashboard.renderTopicTasks("m1", "top1");
      const nav = document.getElementById("header-breadcrumbs");
      const before = Array.from(nav.children);

      document.getElementById("editor-author-note-filter").click();

      expect(Array.from(nav.children)).toEqual(before);
    });

    it("waits for cards to leave before showing an empty author-note result", async () => {
      dashboard.catalog = [
        {
          id: "m1",
          name: "Module 1",
          topics: [{ id: "top1", name: "Topic 1", tasks: [{ id: "t1", name: "Clean task", type: "test" }] }],
        },
      ];
      dashboard.renderGrid();
      const grid = document.querySelector("main .grid");
      const createTaskCard = document.querySelector('[data-role="create-task-card"]');

      document.getElementById("editor-author-note-filter").click();

      expect(grid.querySelector(".editor-grid-empty-state")).toBeNull();
      expect(grid.contains(createTaskCard)).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 210));
      expect(grid.querySelector(".editor-grid-empty-state")).not.toBeNull();
      expect(grid.querySelectorAll(".task-card")).toHaveLength(0);
    });

    it("reorders cards without replacing their DOM nodes", () => {
      dashboard.catalog = buildCatalog();
      dashboard.renderGrid();
      const grid = document.querySelector("main .grid");
      const before = Object.fromEntries(
        Array.from(grid.querySelectorAll(".task-card")).map((card) => [card.dataset.taskId, card])
      );

      dashboard.currentSort = "alphabet";
      dashboard.renderGrid();

      const after = Array.from(grid.querySelectorAll(".task-card"));
      expect(after.map((card) => card.dataset.taskId)).toEqual(["m1:top1:t1", "m1:top1:t3", "m1:top1:t2"]);
      after.forEach((card) => {
        expect(card).toBe(before[card.dataset.taskId]);
      });
    });

    it("toggleSelectionMode reveals checkboxes in-place without re-render", () => {
      dashboard.catalog = buildCatalog();
      dashboard.renderGrid();
      const refreshSpy = vi.spyOn(dashboard, "refreshCurrentView");
      const gridSpy = vi.spyOn(dashboard, "renderGrid");

      dashboard.toggleSelectionMode();
      expect(refreshSpy).not.toHaveBeenCalled();
      expect(gridSpy).not.toHaveBeenCalled();
      const wrappers = Array.from(document.querySelectorAll(".editor-task-card-selection"));
      expect(wrappers.length).toBe(3);
      wrappers.forEach((wrap) => {
        expect(wrap.classList.contains("editor-task-card-selection--visible")).toBe(true);
      });

      dashboard.toggleSelectionMode();
      expect(refreshSpy).not.toHaveBeenCalled();
      expect(gridSpy).not.toHaveBeenCalled();
      wrappers.forEach((wrap) => {
        expect(wrap.classList.contains("editor-task-card-selection--visible")).toBe(false);
      });
    });

    it("theme change triggers a single view refresh", async () => {
      dashboard.catalog = buildCatalog();
      dashboard.renderGrid();
      const refreshSpy = vi.spyOn(dashboard, "refreshCurrentView");
      const gridSpy = vi.spyOn(dashboard, "renderGrid");

      document.documentElement.setAttribute("data-theme", "dark");
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(gridSpy).toHaveBeenCalledTimes(1);

      document.documentElement.removeAttribute("data-theme");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    it("preview banner is rebuilt only when session state changes", async () => {
      const session = {
        session_id: "s1",
        current_task: { id: "t1", name: "Task One" },
        display_index: 1,
        total_tasks: 2,
        task_modified: false,
        source_context: { moduleId: "m1", topicId: "top1" },
      };
      let active = session;
      global.fetch = vi.fn((url) => {
        if (String(url).includes("/api/editor/preview-session/active")) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ ok: true, active_session: active }),
          });
        }
        return Promise.resolve({ ok: true, json: async () => ({ ok: true }) });
      });
      const renderSpy = vi.spyOn(dashboard, "renderPreviewBanner");

      await dashboard.checkActivePreviewSession();
      expect(renderSpy).toHaveBeenCalledTimes(1);

      await dashboard.checkActivePreviewSession();
      expect(renderSpy).toHaveBeenCalledTimes(1);

      active = { ...session, display_index: 2 };
      await dashboard.checkActivePreviewSession();
      expect(renderSpy).toHaveBeenCalledTimes(2);

      active = null;
      await dashboard.checkActivePreviewSession();
      const container = document.getElementById("editor-preview-banner-container");
      expect(container.innerHTML).toBe("");
      expect(dashboard.previewBannerSignature).toBe(null);
    });
  });

  describe("Sidebar module and topic actions", () => {
    it("starts module rename without opening the module view", () => {
      const module = { id: "m1", name: "Module 1", topics: [] };
      dashboard.catalog = [module];
      const moduleEl = dashboard.createModuleElement(module);
      document.body.appendChild(moduleEl);
      const openSpy = vi.spyOn(dashboard, "renderModuleTopics");

      const action = moduleEl.querySelector('[data-action="rename-module"]');
      expect(action.classList.contains("editor-sidebar-tree-icon-button")).toBe(true);
      action.click();

      expect(openSpy).not.toHaveBeenCalled();
      expect(moduleEl.querySelector('input[type="text"]')).not.toBeNull();
    });

    it("starts topic rename without opening the topic view", () => {
      const module = { id: "m1", name: "Module 1", topics: [{ id: "t1", name: "Topic 1", tasks: [] }] };
      dashboard.catalog = [module];
      const topicEl = dashboard.createTopicElement(module.topics[0], module.id);
      document.body.appendChild(topicEl);
      const openSpy = vi.spyOn(dashboard, "renderTopicTasks");

      topicEl.querySelector('[data-action="rename-topic"]').click();

      expect(openSpy).not.toHaveBeenCalled();
      expect(topicEl.querySelector('input[type="text"]')).not.toBeNull();
    });
  });

  describe("Archived card actions and sidebar label wrapping", () => {
    const buildCatalog = () => [
      {
        id: "m1",
        name: "Module 1",
        topics: [
          {
            id: "top1",
            name: "Topic 1",
            tasks: [
              { id: "t1", name: "Active task", type: "test", created_at: "2026-11-09T10:00:00Z" },
              { id: "t2", name: "Archived task", type: "test", created_at: "2026-11-09T10:00:00Z" },
            ],
          },
        ],
      },
    ];

    it("keeps play/rename visible but disabled with an explanatory tooltip on archived cards", () => {
      dashboard.catalog = buildCatalog();
      dashboard.workspaceLimits = {
        plan: "free",
        tasks: {
          personal_count: 2,
          personal_limit: 100,
          archived_count: 1,
          archived_items: [{ id: "m1/top1/t2" }],
        },
      };
      dashboard.renderGrid();

      const archivedCard = document.querySelector('article[data-task-id="m1:top1:t2"]');
      const activeCard = document.querySelector('article[data-task-id="m1:top1:t1"]');
      const archivedPlay = archivedCard.querySelector('[data-action="play-task"]');
      const archivedRename = archivedCard.querySelector('[data-action="rename-task"]');

      expect(archivedPlay).not.toBeNull();
      expect(archivedRename).not.toBeNull();
      expect(archivedPlay.disabled).toBe(true);
      expect(archivedRename.disabled).toBe(true);
      expect(archivedPlay.getAttribute("title")).toContain("Архив Premium");
      expect(archivedPlay.getAttribute("aria-label")).toContain("Архив Premium");
      expect(archivedRename.getAttribute("title")).toContain("Архив Premium");
      expect(
        archivedCard.querySelectorAll(".editor-task-card-actions button, .editor-task-card-actions input").length
      ).toBe(4);

      expect(activeCard.querySelector('[data-action="play-task"]').disabled).toBe(false);
      expect(activeCard.querySelector('[data-action="rename-task"]').disabled).toBe(false);
    });

    it("sidebar task labels are not single-line truncated", () => {
      dashboard.catalog = buildCatalog();
      dashboard.renderSidebar();
      const label = document.querySelector('[data-sidebar-task-id="t1"] .editor-sidebar-tree-label');
      expect(label).not.toBeNull();
      expect(label.classList.contains("truncate")).toBe(false);
      expect(label.getAttribute("title")).toBe("Active task");
    });
  });
});
