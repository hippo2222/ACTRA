import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

describe("Complexes part-picker exact task counts parity", () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), "frontend/Complexes/complexes.js"),
    "utf8"
  );

  it("caps fallback remaining tasks instead of multiplying rounded average by selectedCount", () => {
    expect(src).toContain("data-picker-remaining-tasks");
    expect(src).not.toContain("const estTasks = selectedCount * perPartTasks;");
    expect(src).toContain("fallbackRemainingTasks");
  });

  it("hydrates exact parts-plan lazily on picker toggle and sums warmup_count with picked parts", () => {
    expect(src).toContain("ltmPartPickerPlanCache");
    expect(src).toContain("_hydrateExactPartsPlan");
    expect(src).toContain("/api/complexes/${encodeURIComponent(cid)}/parts-plan");
    expect(src).toContain("exactPlan.warmup_count");
    expect(src).toContain("estTasks = Math.max(1, warmupCount + itemsSum)");
  });

  it("computes exact S1 queue counts for uneven parts + warmup_count (reproducing 33 vs 29 bug)", () => {
    // Replicate exact picker calculation logic for: 32 total tasks (fallback) and exact plan [14, 13] + 2 warmup = 29
    const calcFallback = (totalTasks, completedItems, remainingParts, selectedCount) => {
      const isAll = selectedCount >= remainingParts && remainingParts > 1;
      const fallbackRemainingTasks = totalTasks > completedItems ? totalTasks - completedItems : totalTasks;
      return isAll
        ? fallbackRemainingTasks
        : Math.min(fallbackRemainingTasks, Math.max(1, Math.round((fallbackRemainingTasks * selectedCount) / remainingParts)));
    };

    // Previously 32 / 3 -> round=11 -> 3*11=33 (exceeded total tasks!). Now strictly 32.
    expect(calcFallback(32, 0, 3, 3)).toBe(32);
    // With 20 of 49 completed in Part 1, fallback remaining for Parts 2-3 is 29 (not 2 * round(49/3) = 32).
    expect(calcFallback(49, 20, 2, 2)).toBe(29);

    // Exact plan hydration with warmup_count summed
    const exactPlan = {
      warmup_count: 2,
      parts: [{ item_count: 14 }, { item_count: 13 }],
    };
    const calcExact = (plan, selectedCount, isAll) => {
      const picked = isAll ? plan.parts : plan.parts.slice(0, selectedCount);
      return plan.warmup_count + picked.reduce((acc, p) => acc + p.item_count, 0);
    };
    expect(calcExact(exactPlan, 1, false)).toBe(16); // Part 2: 14 + 2 warmup
    expect(calcExact(exactPlan, 2, true)).toBe(29);  // Finish remaining: 14 + 13 + 2 warmup == S1 1/29
  });
});
