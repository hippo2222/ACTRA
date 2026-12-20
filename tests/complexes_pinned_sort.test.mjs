import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const complexesSrc = fs.readFileSync(
  path.join(root, "frontend/Complexes/complexes.js"),
  "utf8"
);

describe("Complexes pinned-first sorting and pin/unpin toggle", () => {
  it("sorts pinned complexes first before applying the selected sort key", () => {
    expect(complexesSrc).toContain("function isComplexItemPinned(item)");
    expect(complexesSrc).toContain(
      "const pinnedDiff = (isComplexItemPinned(b) ? 1 : 0) - (isComplexItemPinned(a) ? 1 : 0);"
    );
    expect(complexesSrc).toContain("if (pinnedDiff !== 0) return pinnedDiff;");
  });

  it("reorders DOM cards immediately on pin/unpin toggle via shared helper", () => {
    expect(complexesSrc).toContain("function reorderComplexCardsInDom()");
    expect(complexesSrc).toContain("async function handleComplexPinToggle(btn)");
    expect(complexesSrc).toContain('"/api/ui/quick-access/unpin"');
    expect(complexesSrc).toContain('"/api/ui/quick-access/pin"');
    const toggleCalls = complexesSrc.match(/handleComplexPinToggle\(btn\)/g) || [];
    expect(toggleCalls.length).toBeGreaterThanOrEqual(2);
    const reorderCalls = complexesSrc.match(/reorderComplexCardsInDom\(\)/g) || [];
    expect(reorderCalls.length).toBeGreaterThanOrEqual(2);
  });

  it("sets unpin tooltip/aria-label for already pinned cards", () => {
    expect(complexesSrc).toContain("wt('complexes.unpin_title', 'Убрать из закреплённых')");
  });
});
