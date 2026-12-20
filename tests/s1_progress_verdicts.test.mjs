import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const taskRendererSrc = fs.readFileSync(
  path.join(root, "frontend/S1/task-renderer.js"),
  "utf8"
);
const sessionApiSrc = fs.readFileSync(
  path.join(root, "desktop-app/api/session_api.py"),
  "utf8"
);

describe("S1 progress bar segment verdicts", () => {
  it("does not include dynamic queue total in iterKey so retries do not wipe past verdicts", () => {
    const match = taskRendererSrc.match(/const iterKey = \[([\s\S]*?)\]\.join\("\|"\);/);
    expect(match).not.toBeNull();
    expect(match[1]).not.toContain("total");
  });

  it("hydrates SessionState.progressVerdicts from task.queue.verdicts", () => {
    expect(taskRendererSrc).toContain("task.queue.verdicts");
    expect(taskRendererSrc).toContain('(sv === "ok" || sv === "fail")');
    expect(taskRendererSrc).toContain("SessionState.progressVerdicts[i] = sv;");
  });

  it("exposes queue.verdicts from SessionAPI.get_current_task", () => {
    expect(sessionApiSrc).toContain("def _build_queue_verdicts(");
    expect(sessionApiSrc).toContain('"verdicts": self._build_queue_verdicts(session, index_in_queue),');
  });
});
