import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const testEditorJs = fs.readFileSync(
  path.join(root, "frontend/Editor/test_editor.js"),
  "utf8"
);
const testEditorCss = fs.readFileSync(
  path.join(root, "frontend/Editor/test_editor.css"),
  "utf8"
);

function extractAutoResizeHelper() {
  const start = testEditorJs.indexOf("autoResizeFieldTextarea(");
  const end = testEditorJs.indexOf("autoResizeQuestionTextarea()", start);
  if (start < 0 || end < 0 || end <= start) {
    throw new Error("Could not find autoResizeFieldTextarea in test_editor.js");
  }
  const methodSrc = testEditorJs.slice(start, end);
  const factory = new Function(`return ({ ${methodSrc} }).autoResizeFieldTextarea;`);
  return factory();
}

describe("TestEditor option & explanation textarea auto-resize", () => {
  it("expands textarea height to scrollHeight with overflow-y hidden, and caps at maxHeight with auto scroll", () => {
    const autoResizeFieldTextarea = extractAutoResizeHelper();

    const makeTextarea = (scrollHeight) => ({
      scrollHeight,
      style: { height: "", overflowY: "" },
    });

    // Short text -> clamps to minHeight (36px) with hidden overflow
    const shortTa = makeTextarea(20);
    autoResizeFieldTextarea(shortTa, { minHeight: 36, maxHeight: 240 });
    expect(shortTa.style.height).toBe("36px");
    expect(shortTa.style.overflowY).toBe("hidden");

    // Multi-line option text (92px) -> expands fully with hidden overflow
    const multiTa = makeTextarea(92);
    autoResizeFieldTextarea(multiTa, { minHeight: 36, maxHeight: 240 });
    expect(multiTa.style.height).toBe("92px");
    expect(multiTa.style.overflowY).toBe("hidden");

    // Very long text (380px) -> caps at maxHeight (240px) and enables scroll
    const hugeTa = makeTextarea(380);
    autoResizeFieldTextarea(hugeTa, { minHeight: 36, maxHeight: 240 });
    expect(hugeTa.style.height).toBe("240px");
    expect(hugeTa.style.overflowY).toBe("auto");
  });

  it("wires auto-resize into renderOptions, input, explanation, and window resize with safe rAF guard", () => {
    expect(testEditorJs).toContain("this.autoResizeOptionTextarea(e.target);");
    expect(testEditorJs).toContain("this.autoResizeAllOptionTextareas();");
    expect(testEditorJs).toContain("this.autoResizeExplanationTextarea();");
    expect(testEditorJs).toContain("this.autoResizeAllTextareas();");
    expect(testEditorJs).toContain("if (typeof requestAnimationFrame === 'function')");
    expect(testEditorCss).toContain("min-height: 2.25rem;");
    expect(testEditorCss).toContain("overflow-y: hidden;");
  });
});
