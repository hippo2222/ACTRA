/* @vitest-environment jsdom */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Floating selection action bars & Material Symbols flex safety", () => {
  it("prevents flex compression of Material Symbols globally in fonts.css", () => {
    const fontsCss = readText("frontend/assets/fonts.css");
    expect(fontsCss).toMatch(/\.material-symbols-outlined\s*\{[^}]*flex-shrink:\s*0;/s);
  });

  it("includes w-max and max-w-[calc(100vw-2rem)] utilities in compiled tailwind.css", () => {
    const tailwindCss = readText("frontend/assets/tailwind.css");
    expect(tailwindCss).toContain(".w-max{");
    expect(tailwindCss).toContain("calc(100vw - 2rem)");
    expect(tailwindCss).toContain(".whitespace-nowrap{");
  });

  it("configures Editor #selection-action-bar to size to content without wrapping or shrinking icons", () => {
    const dashboardSrc = readText("frontend/Editor/dashboard.js");
    const setupMatch = dashboardSrc.match(/setupSelectionControls\(\)\s*\{[\s\S]*?document\.body\.appendChild\(actionBar\);/);
    expect(setupMatch).toBeTruthy();
    const block = setupMatch[0];

    expect(block).toContain("w-max max-w-[calc(100vw-2rem)] overflow-x-auto");
    expect(block).toContain('id="selection-counter"');

    const container = document.createElement("div");
    const classLine = block.match(/actionBar\.className\s*=\s*'([^']+)'/);
    const innerMatch = block.match(/actionBar\.innerHTML\s*=\s*`([\s\S]*?)`;/);
    expect(classLine && innerMatch).toBeTruthy();
    container.className = classLine[1];
    container.innerHTML = innerMatch[1].replace(/\$\{wt\([^,]+,\s*'([^']+)'\)\}/g, "$1");

    const icons = Array.from(container.querySelectorAll(".material-symbols-outlined"));
    expect(icons.length).toBe(7);
    icons.forEach((icon) => {
      expect(icon.className).toContain("shrink-0");
    });

    const buttons = Array.from(container.querySelectorAll("button"));
    expect(buttons.length).toBe(7);
    buttons.forEach((btn) => {
      expect(btn.className).toContain("shrink-0");
      if (btn.dataset.role !== "selection-cancel") {
        expect(btn.className).toContain("whitespace-nowrap");
      }
    });
  });

  it("configures Complexes #complex-selection-action-bar and centered toasts with w-max", () => {
    const complexesHtml = readText("frontend/Complexes/index.html");
    const barSection = complexesHtml.match(/id="complex-selection-action-bar"[\s\S]*?<\/div>/);
    expect(barSection).toBeTruthy();
    expect(barSection[0]).toContain("w-max max-w-[calc(100vw-2rem)]");
    expect(barSection[0]).toContain("whitespace-nowrap");

    for (const rel of [
      "frontend/assets/SharedProfileModal.js",
      "frontend/Editor/import_manager.js",
      "frontend/statistics/statistics.js",
    ]) {
      const code = readText(rel);
      expect(code).toContain("left-1/2 -translate-x-1/2 w-max max-w-[calc(100vw-2rem)]");
    }
  });
});
