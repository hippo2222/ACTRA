import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

function read(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Bulk selection contract across Complex Creator, Editor Dashboard, and Complexes", () => {
  it("provides tri-state topic & module checkboxes, reset button, left-list select-all, and theory picker select-all in Complexes/create.html", () => {
    const html = read("frontend/Complexes/create.html");

    // 1. Topic & module tri-state checkboxes wired to setCatalogSelectionForRefs
    expect(html).toContain("data-module-select-all");
    expect(html).toContain("data-topic-select-all");
    expect(html).toContain("setCatalogSelectionForRefs(moduleRefs, modCheckbox.checked)");
    expect(html).toContain("setCatalogSelectionForRefs(topicRefs, topicCheckbox.checked)");
    expect(html).toContain("cb.indeterminate = true");

    // 2. Catalog reset selection button
    expect(html).toContain('id="clear-catalog-selection"');
    expect(html).toContain("clearCatalogSelection()");

    // 3. Left list ("Задания в комплексе") select-all / deselect-all toggle
    expect(html).toContain('id="select-all-in-complex"');
    expect(html).toContain("function toggleSelectAllInComplex()");
    expect(html).toContain("function updateSelectAllInComplexUi()");

    // 4. Theory block task picker select-all tri-state checkbox
    expect(html).toContain('id="theory-picker-select-all"');
    expect(html).toContain("pickerSelectAll.indeterminate = someBound");
  });

  it("makes selectAllVisibleTasks bidirectional in Editor/dashboard.js", () => {
    const src = read("frontend/Editor/dashboard.js");
    expect(src).toContain("const allVisibleSelected = visibleIds.every(taskId => this.selectedTasks.has(taskId));");
    expect(src).toContain("this.selectedTasks.delete(taskId);");
  });

  it("makes selectAllVisibleComplexes bidirectional in Complexes/complexes.js", () => {
    const src = read("frontend/Complexes/complexes.js");
    expect(src).toContain("const allSelected = targetIds.length > 0 && targetIds.every((complexId) => selectedComplexes.has(complexId));");
    expect(src).toContain("selectedComplexes.delete(complexId);");
  });

  it("maintains 100% i18n parity for new create.* bulk selection keys across ru/en/uk", () => {
    const keys = [
      "select_all_btn",
      "deselect_all_btn",
      "clear_selection_btn",
      "all_tasks_in_complex",
      "select_topic_tasks",
      "deselect_topic_tasks",
      "select_module_tasks",
      "deselect_module_tasks",
    ];
    for (const lang of ["ru", "en", "uk"]) {
      const json = JSON.parse(read(`frontend/assets/locales/${lang}.json`));
      for (const k of keys) {
        expect(json.create?.[k], `Missing create.${k} in ${lang}.json`).toBeTruthy();
      }
    }
  });
});
