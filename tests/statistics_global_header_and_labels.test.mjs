import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("Statistics & Calendar GlobalHeader migration and localized task types", () => {
  it("mounts GlobalHeader and removes legacy #streak-badge header on statistics.html and calendar.html", () => {
    const statsHtml = fs.readFileSync(path.join(root, "frontend/statistics/statistics.html"), "utf8");
    const calHtml = fs.readFileSync(path.join(root, "frontend/Calendar/calendar.html"), "utf8");

    expect(statsHtml).toContain('/assets/global-header.css');
    expect(statsHtml).toContain('/assets/GlobalHeader.js');
    expect(statsHtml).toContain('data-global-header data-app-section="statistics"');
    expect(statsHtml).toContain('<h1');
    expect(statsHtml).not.toContain('id="streak-badge"');

    expect(calHtml).toContain('/assets/global-header.css');
    expect(calHtml).toContain('/assets/GlobalHeader.js');
    expect(calHtml).toContain('data-global-header data-app-section="calendar"');
    expect(calHtml).toContain('<h1');
    expect(calHtml).not.toContain('id="streak-badge"');
  });

  it("localizes image_labeling and filters unknown microcards in statistics.js", () => {
    const dom = new JSDOM(
      `<!doctype html><html><body>
        <div id="performance-bars"></div>
        <div id="microcards-performance" class="hidden"><div id="microcards-performance-bars"></div></div>
      </body></html>`,
      { url: "http://localhost:8000/statistics", runScripts: "outside-only" }
    );
    const { window } = dom;
    global.window = window;
    global.document = window.document;
    global.HTMLElement = window.HTMLElement;
    global.Node = window.Node;
    window.fetch = async () => ({ ok: true, json: async () => ({ ok: true }) });
    window.requestAnimationFrame = (cb) => cb();

    const statsJs = fs.readFileSync(path.join(root, "frontend/statistics/statistics.js"), "utf8")
      .replace(/StatisticsApp\.init\(\)/g, "void 0");
    vm.runInContext(statsJs + "\nwindow.__StatisticsApp = StatisticsApp;", dom.getInternalVMContext());
    const StatisticsApp = window.__StatisticsApp;

    StatisticsApp.state.complexStats = { c1: { attempts: 10 } };
    StatisticsApp.state.stats = {
      by_task_type: {
        click: { attempts: 10, success_rate: 0.91, average_score: 91 },
        image_labeling: { attempts: 6, success_rate: 0.17, average_score: 17 },
      },
      microcards: {
        reviews_total: 52,
        correct_rate: 0.5,
        by_card_type: {
          unknown: { reviews: 52, correct_rate: 0 },
        },
      },
    };

    StatisticsApp.renderPerformance();

    const perfText = window.document.getElementById("performance-bars").textContent;
    expect(perfText).toContain("Подписи на рисунке");
    expect(perfText).not.toContain("Image Labeling");

    const mcText = window.document.getElementById("microcards-performance-bars").textContent;
    expect(mcText).not.toContain("unknown");
    expect(mcText).toContain("Точность");

    expect(StatisticsApp.formatAttemptsCount(1)).toBe("1 попытка");
    expect(StatisticsApp.formatAttemptsCount(2)).toBe("2 попытки");
    expect(StatisticsApp.formatAttemptsCount(5)).toBe("5 попыток");
    expect(StatisticsApp.formatAttemptsCount(11)).toBe("11 попыток");
    expect(StatisticsApp.formatAttemptsCount(21)).toBe("21 попытка");
  });
});
