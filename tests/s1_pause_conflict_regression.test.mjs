import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const sessionControlsSrc = fs.readFileSync(
  path.join(root, "frontend/S1/session-controls.js"),
  "utf8"
);
const s1MainSrc = fs.readFileSync(
  path.join(root, "frontend/S1/main.js"),
  "utf8"
);
const sessionRoutesSrc = fs.readFileSync(
  path.join(root, "desktop-app/routes/session_routes.py"),
  "utf8"
);

describe("S1 unexpected pause / 409 conflict regression", () => {
  it("gates handlePausedConflict strictly on error === 'session_paused'", () => {
    expect(sessionControlsSrc).not.toMatch(/if\s*\(\s*status\s*===\s*409\s*\)\s*\{/);
    const pausedMatches = sessionControlsSrc.match(
      /status\s*===\s*409\s*&&\s*(?:data|resp)\s*&&\s*(?:data|resp)\.error\s*===\s*"session_paused"/g
    );
    expect(pausedMatches?.length).toBeGreaterThanOrEqual(4);
  });

  it("handles task_id_mismatch 409 by resyncing instead of showing pause modal", () => {
    expect(sessionControlsSrc).toContain('error === "task_id_mismatch"');
    expect(sessionControlsSrc).toContain("handleTaskMismatchConflict()");
    expect(sessionControlsSrc).toContain("wt('s1.task_mismatch_sync'");
  });

  it("sends pause_source='unload_beacon' and client_ts on beforeunload", () => {
    expect(sessionControlsSrc).toContain('basePayload.pause_source = "unload_beacon";');
    expect(sessionControlsSrc).toContain("basePayload.client_ts = Date.now();");
  });

  it("recovers from bfcache pageshow when SessionState.paused was set on unload", () => {
    expect(sessionControlsSrc).toContain('window.addEventListener("pageshow"');
    expect(sessionControlsSrc).toContain("if (!e || !e.persisted) return;");
  });

  it("refreshes last_resumed_at via resumeSession on pendingUnloadPauseRestore even if GET /task was not paused yet", () => {
    expect(s1MainSrc).toMatch(
      /pendingUnloadPauseRestore\s*&&\s*status\s*===\s*200\s*&&\s*data\s*&&\s*data\.ok\s*===\s*true\s*\)\s*\{/
    );
    expect(s1MainSrc).toContain("source: 's1_reload_restore'");
  });

  it("auto-resumes paused sessions on active POST endpoints in session_routes.py", () => {
    expect(sessionRoutesSrc).toContain('source="task_submit_auto_resume"');
    expect(sessionRoutesSrc).toContain('source="check_step_auto_resume"');
    expect(sessionRoutesSrc).toContain('source="task_next_auto_resume"');
  });
});
