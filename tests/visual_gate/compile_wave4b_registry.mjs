import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeGateVerdict, extractCriticReport, formatRegistryMarkdown } from "./verdict.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const VG_DIR = path.join(REPO_ROOT, "artifacts", "visual_gate");

const reportsPath = path.join(VG_DIR, "wave4b_critic_reports.json");
const briefsPath = path.join(VG_DIR, "wave4b_critic_briefs.json");

const reportsDoc = JSON.parse(fs.readFileSync(reportsPath, "utf8"));
const briefsDoc = JSON.parse(fs.readFileSync(briefsPath, "utf8"));

const groupOrder = [];
const byGroup = new Map();

for (const b of briefsDoc.briefs || []) {
  if (!byGroup.has(b.screenId)) {
    byGroup.set(b.screenId, {
      screenId: b.screenId,
      viewport: "1280x720",
      criticReports: [],
    });
    groupOrder.push(b.screenId);
  }
}

for (const entry of reportsDoc.reports || []) {
  const parsed = extractCriticReport(entry.rawResponse);
  const group = byGroup.get(entry.screenId);
  if (!group) {
    throw new Error(`Unknown screenId in wave4b_critic_reports.json: ${entry.screenId}`);
  }
  group.criticReports.push(parsed);
}

const runs = groupOrder.map((screenId) => {
  const g = byGroup.get(screenId);
  return {
    screenId: g.screenId,
    viewport: g.viewport,
    sensorReport: { passed: true, findings: [] },
    criticReports: g.criticReports,
    resolutions: {},
  };
});

const verdict = computeGateVerdict({
  runs,
  uncoveredScope: [
    "Тёмная тема (dark) и тема light-b не проверялись; все скриншоты Wave 4B сняты в светлой теме при ширине 1280×720.",
    "Мобильные и планшетные разрешения (< 1024px) не входили в панель слепых критиков.",
    "Скриншоты на разрешении 1280×800 и сценарий mistakes_text_errors_huge проверялись DOM-сенсорами на Этапе 4А (72/72 PASS), но не подавались слепым критикам в 4Б.",
    "На двух прокручиваемых сценариях Этапа 4А (mistakes_text_errors_huge_after и open_answer_multi_sim_after) использовался allowVerticalScroll: true при строгом контроле overflowX.",
    "Дополнительно в открытых скриншотах S1 не проверялись состояния редактирования заданий (Task Editor), Каталога и Календаря.",
  ],
});

const registryMd = formatRegistryMarkdown(verdict);
const registryPath = path.join(VG_DIR, "wave4b_critic_registry.md");
const verdictPath = path.join(VG_DIR, "wave4b_verdict.json");

fs.writeFileSync(registryPath, registryMd, "utf8");
fs.writeFileSync(verdictPath, JSON.stringify(verdict, null, 2), "utf8");

const countsByGroup = groupOrder.map((screenId) => {
  const items = verdict.registry.filter((r) => r.screenId === screenId);
  return {
    screenId,
    critics: byGroup.get(screenId).criticReports.length,
    Blocker: items.filter((i) => i.severity === "Blocker").length,
    Major: items.filter((i) => i.severity === "Major").length,
    Minor: items.filter((i) => i.severity === "Minor").length,
  };
});

const totalCounts = {
  Blocker: verdict.registry.filter((i) => i.severity === "Blocker").length,
  Major: verdict.registry.filter((i) => i.severity === "Major").length,
  Minor: verdict.registry.filter((i) => i.severity === "Minor").length,
};

console.log(
  JSON.stringify(
    {
      verdictStatus: verdict.status,
      protocolViolationCount: verdict.summary.protocolViolationCount,
      openBlockingCount: verdict.summary.openBlockingCount,
      totalFindingsRecorded: verdict.summary.totalFindings,
      totalCounts,
      countsByGroup,
      registryPath,
      verdictPath,
    },
    null,
    2
  )
);
