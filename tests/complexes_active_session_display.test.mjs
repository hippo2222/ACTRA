import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const complexesSrc = fs.readFileSync(
  path.join(root, "frontend/Complexes/complexes.js"),
  "utf8"
);
const mainLogicSrc = fs.readFileSync(
  path.join(root, "frontend/assets/MainLogic.js"),
  "utf8"
);

function extractComplexesHelpers(lang = "ru") {
  const startIdx = complexesSrc.indexOf("function parseSessionTime(");
  const endIdx = complexesSrc.indexOf("function formatDateLabel(");
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
    throw new Error("Could not locate session helper functions in complexes.js");
  }
  const snippet = complexesSrc.slice(startIdx, endIdx);
  const factory = new Function(
    "window",
    `${snippet}; return { parseSessionTime, getSessionLane, isSessionResumable, getSessionProgressInfo, pickPreferredSession, formatPausedAt };`
  );
  return factory({ i18n: { getLang: () => lang } });
}

describe("Complexes & Main active session display", () => {
  it("pickPreferredSession prefers newer active session over older paused session, and uses paused as tie-breaker", () => {
    const { pickPreferredSession, isSessionResumable } = extractComplexesHelpers("ru");

    const olderPaused = {
      session_id: "sess_old",
      paused: true,
      is_active: true,
      paused_at: "2026-12-20T10:00:00Z",
    };
    const newerActive = {
      session_id: "sess_new",
      paused: false,
      is_active: true,
      updated_at: "2026-12-25T10:00:00Z",
    };

    expect(isSessionResumable(newerActive)).toBe(true);
    expect(isSessionResumable(olderPaused)).toBe(true);
    expect(pickPreferredSession(olderPaused, newerActive)?.session_id).toBe("sess_new");
    expect(pickPreferredSession(newerActive, olderPaused)?.session_id).toBe("sess_new");

    const tiedActive = {
      session_id: "sess_tie_active",
      paused: false,
      is_active: true,
      updated_at: "2026-12-25T10:00:00Z",
    };
    const tiedPaused = {
      session_id: "sess_tie_paused",
      paused: true,
      is_active: true,
      paused_at: "2026-12-25T10:00:00Z",
    };
    expect(pickPreferredSession(tiedActive, tiedPaused)?.session_id).toBe("sess_tie_paused");
  });

  it("formatPausedAt formats according to active i18n language", () => {
    const ruHelpers = extractComplexesHelpers("ru");
    const enHelpers = extractComplexesHelpers("en");
    const sampleIso = "2026-12-25T10:30:00Z";

    const ruFormatted = ruHelpers.formatPausedAt(sampleIso);
    const enFormatted = enHelpers.formatPausedAt(sampleIso);
    expect(ruFormatted).toBeTruthy();
    expect(enFormatted).toBeTruthy();
    expect(ruFormatted).not.toBe(enFormatted);
  });

  it("refreshes complexes and main quick-access on pageshow bfcache restore", () => {
    expect(complexesSrc).toContain('window.addEventListener("pageshow"');
    expect(complexesSrc).toContain("if (event && event.persisted)");
    expect(mainLogicSrc).toContain("window.addEventListener('pageshow'");
    expect(mainLogicSrc).toContain("loadQuickAccess().catch(() => {});");
  });

  it("maintains 100% locale parity for active/paused session keys across ru, en, uk", () => {
    const requiredComplexesKeys = [
      "status_paused",
      "status_in_progress",
      "paused_at_label",
      "in_progress_at_label",
      "paused_attempt",
      "in_progress_attempt",
      "btn_continue_review_title",
      "btn_delete_review_session",
      "daily_mix_card_title",
      "daily_mix_badge",
      "daily_mix_card_desc",
      "daily_mix_cancel_title",
      "daily_mix_discard",
      "daily_mix_cancel_confirm_title",
      "daily_mix_cancel_confirm_msg",
      "daily_mix_cancelled_what",
    ];
    for (const lang of ["ru", "en", "uk"]) {
      const json = JSON.parse(
        fs.readFileSync(path.join(root, `frontend/assets/locales/${lang}.json`), "utf8")
      );
      for (const key of requiredComplexesKeys) {
        expect(json.complexes?.[key], `${lang}.json missing complexes.${key}`).toBeTruthy();
      }
      expect(
        json.main?.session_in_progress_title,
        `${lang}.json missing main.session_in_progress_title`
      ).toBeTruthy();
    }
  });
});
