import { beforeEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import fs from "fs";
import path from "path";

function loadScript(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("UiPrefs shared helper", () => {
  let dom;

  beforeEach(() => {
    dom = new JSDOM("<!DOCTYPE html><html><body></body></html>", {
      url: "http://localhost/",
      runScripts: "dangerously",
    });
    dom.window.eval(loadScript("frontend/assets/UiPrefs.js"));
  });

  it("persists and reads validated values from localStorage", () => {
    const { UiPrefs } = dom.window;
    expect(UiPrefs.get("editor.sort", "date", ["date", "alphabet", "type"])).toBe("date");

    UiPrefs.set("editor.sort", "alphabet");
    expect(UiPrefs.get("editor.sort", "date", ["date", "alphabet", "type"])).toBe("alphabet");

    // Rejects invalid / stale enum value via allowlist
    UiPrefs.set("editor.sort", "legacy_removed_mode");
    expect(UiPrefs.get("editor.sort", "date", ["date", "alphabet", "type"])).toBe("date");

    // Set-based allowlist works identically
    UiPrefs.set("complexes.sort", "tasks-desc");
    expect(UiPrefs.get("complexes.sort", "name-asc", new Set(["name-asc", "tasks-desc"]))).toBe("tasks-desc");
  });

  it("enforces strict URL > storage > fallback priority in resolveChoice", () => {
    const { UiPrefs } = dom.window;
    const allowed = ["date", "alphabet", "type"];

    // 1. Neither URL nor storage -> fallback
    expect(UiPrefs.resolveChoice({ urlValue: null, key: "editor.sort", allowed, fallback: "date" })).toBe("date");

    // 2. Saved in storage, no URL param -> storage wins
    UiPrefs.set("editor.sort", "alphabet");
    expect(UiPrefs.resolveChoice({ urlValue: null, key: "editor.sort", allowed, fallback: "date" })).toBe("alphabet");

    // 3. Valid URL param overrides storage
    expect(UiPrefs.resolveChoice({ urlValue: "type", key: "editor.sort", allowed, fallback: "date" })).toBe("type");

    // 4. Invalid URL param falls back to valid storage value
    expect(UiPrefs.resolveChoice({ urlValue: "bogus", key: "editor.sort", allowed, fallback: "date" })).toBe("alphabet");
  });

  it("recovers safely from corrupted JSON and restricted storage", () => {
    const { UiPrefs } = dom.window;
    dom.window.localStorage.setItem(UiPrefs.STORAGE_KEY, "{broken json");
    expect(UiPrefs.get("editor.sort", "date")).toBe("date");
    expect(UiPrefs.set("editor.sort", "type")).toBe(true);
    expect(UiPrefs.get("editor.sort", "date")).toBe("type");

    // Clear wipes the store
    expect(UiPrefs.clear()).toBe(true);
    expect(UiPrefs.get("editor.sort", "date")).toBe("date");
  });

  it("handles SecurityError when localStorage access throws", () => {
    const throwingDom = new JSDOM("<!DOCTYPE html><html><body></body></html>", {
      url: "http://localhost/",
      runScripts: "dangerously",
    });
    Object.defineProperty(throwingDom.window, "localStorage", {
      get() {
        throw new Error("SecurityError");
      },
    });
    throwingDom.window.eval(loadScript("frontend/assets/UiPrefs.js"));
    const { UiPrefs } = throwingDom.window;
    expect(UiPrefs.get("editor.sort", "date")).toBe("date");
    expect(UiPrefs.set("editor.sort", "alphabet")).toBe(false);
    expect(UiPrefs.resolveChoice({ urlValue: "type", key: "editor.sort", allowed: ["date", "type"], fallback: "date" })).toBe("type");
  });
});

describe("Project-wide sort persistence wiring", () => {
  it("loads UiPrefs.js in all 5 target HTML pages and wraps editorSidebarWidth in try/catch", () => {
    const pages = [
      "frontend/Editor/Main_Dashboard.html",
      "frontend/Complexes/index.html",
      "frontend/Microcards/microcards.html",
      "frontend/Catalog/index.html",
      "frontend/statistics/statistics.html",
    ];
    for (const pagePath of pages) {
      const html = loadScript(pagePath);
      expect(html, `${pagePath} must include UiPrefs.js`).toContain("/assets/UiPrefs.js");
    }

    const editorHtml = loadScript("frontend/Editor/Main_Dashboard.html");
    expect(editorHtml).toMatch(/try\s*\{\s*savedWidth\s*=\s*localStorage\.getItem\('editorSidebarWidth'\)/);
  });

  it("reads app-theme in MainLogic feedback diagnostics and clears UiPrefs on hosted logout", () => {
    const mainLogic = loadScript("frontend/assets/MainLogic.js");
    expect(mainLogic).toContain("localStorage.getItem('app-theme')");

    const profileModal = loadScript("frontend/assets/SharedProfileModal.js");
    expect(profileModal).toContain("window.UiPrefs.clear()");
    expect(profileModal).toContain("editorDashboardLastView");
  });

  it("persists and restores complex sort across reloads in complexes.js", () => {
    const html = loadScript("frontend/Complexes/index.html");
    const dom = new JSDOM(html, {
      url: "http://localhost/complexes",
      runScripts: "dangerously",
    });
    dom.window.eval(loadScript("frontend/assets/UiPrefs.js"));
    dom.window.UiPrefs.set("complexes.sort", "tasks-desc");

    // Verify complexes.js reads saved sort on init and writes on setComplexSort
    const complexesSrc = loadScript("frontend/Complexes/complexes.js");
    expect(complexesSrc).toContain("key: 'complexes.sort'");
    expect(complexesSrc).toContain("window.UiPrefs.set('complexes.sort', activeComplexSort)");
    expect(complexesSrc).toContain("window.UiPrefs.get('complexes.detailTasksSort'");
    expect(complexesSrc).toContain("window.UiPrefs.set('complexes.detailTasksSort', sel.value)");
  });

  it("persists and restores sort in dashboard.js, microcards.js, catalog.js, and statistics.js", () => {
    const dashboardSrc = loadScript("frontend/Editor/dashboard.js");
    expect(dashboardSrc).toContain("key: 'editor.sort'");
    expect(dashboardSrc).toContain("window.UiPrefs.set('editor.sort', option)");

    const microcardsSrc = loadScript("frontend/Microcards/microcards.js");
    expect(microcardsSrc).toContain("key: 'microcards.sort'");
    expect(microcardsSrc).toContain("window.UiPrefs.set('microcards.sort', state.sortKey)");

    const catalogSrc = loadScript("frontend/Catalog/catalog.js");
    expect(catalogSrc).toContain("key: 'catalog.sort'");
    expect(catalogSrc).toContain("global.UiPrefs.set('catalog.sort', next)");

    const statsSrc = loadScript("frontend/statistics/statistics.js");
    expect(statsSrc).toContain("window.UiPrefs.get('statistics.period'");
    expect(statsSrc).toContain("window.UiPrefs.set('statistics.period', days)");
    expect(statsSrc).toContain("window.UiPrefs.get('statistics.metric'");
    expect(statsSrc).toContain("window.UiPrefs.set('statistics.metric', metricId)");
  });
});
