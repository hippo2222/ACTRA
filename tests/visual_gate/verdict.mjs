/**
 * Computable visual gate verdict engine & findings registry generator (Principles P4 & P5).
 */

const BLOCKING_SEVERITIES = new Set(["Blocker", "Major"]);
const VALID_RESOLUTION_STATUSES = new Set(["fixed_in_diff", "accepted_by_user"]);

export function extractCriticReport(rawResponse) {
  if (!rawResponse || typeof rawResponse !== "string") {
    throw new Error("Critic response must be a non-empty string.");
  }
  const fencedMatches = [...rawResponse.matchAll(/```json\s*([\s\S]*?)```/gi)];
  const candidate = fencedMatches.length > 0 ? fencedMatches[fencedMatches.length - 1][1] : rawResponse.trim();
  let parsed;
  try {
    parsed = JSON.parse(candidate);
  } catch (err) {
    throw new Error(`Failed to parse critic JSON block: ${err.message}`);
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Critic report must be a JSON object.");
  }
  if (!parsed.observations || !Array.isArray(parsed.observations.eyeOrder) || !parsed.observations.screenRequestInOwnWords) {
    throw new Error("Critic report violated P2: missing Step 1 Describe-First observations.");
  }
  if (!Array.isArray(parsed.findings)) {
    throw new Error("Critic report must contain a findings array.");
  }
  return parsed;
}

function isBlockingSeverity(severity) {
  return BLOCKING_SEVERITIES.has(String(severity || "").trim());
}

function isResolved(findingKey, resolutions = {}) {
  const entry = resolutions && resolutions[findingKey];
  if (!entry || typeof entry !== "object") return false;
  return VALID_RESOLUTION_STATUSES.has(entry.status) && typeof entry.note === "string" && entry.note.trim().length > 0;
}

export function computeGateVerdict({ runs = [], uncoveredScope = [] } = {}) {
  if (!Array.isArray(runs) || runs.length === 0) {
    throw new Error("computeGateVerdict requires at least one screen run.");
  }

  const normalizedUncovered = Array.isArray(uncoveredScope)
    ? uncoveredScope.map((s) => String(s || "").trim()).filter(Boolean)
    : [];

  const registry = [];
  const openBlocking = [];
  const protocolViolations = [];

  if (normalizedUncovered.length === 0) {
    protocolViolations.push("P5 violation: uncoveredScope must explicitly list states/themes/viewports not checked by this gate.");
  }

  for (const run of runs) {
    const screenId = run.screenId || "unknown_screen";
    const viewport = run.viewport || "unknown_viewport";
    const resolutions = run.resolutions || {};

    const sensorFindings = Array.isArray(run.sensorReport?.findings) ? run.sensorReport.findings : [];
    for (const sf of sensorFindings) {
      const key = `${screenId}:${viewport}:${sf.id}`;
      const blocking = isBlockingSeverity(sf.severity);
      const resolved = isResolved(key, resolutions) || isResolved(sf.id, resolutions);
      const resObj = resolutions[key] || resolutions[sf.id] || null;
      const item = {
        key,
        source: `sensor:${sf.sensor || "dom"}`,
        screenId,
        viewport,
        severity: sf.severity || "Major",
        zone: sf.zone || "-",
        description: sf.message || "",
        status: blocking ? (resolved ? resObj.status : "OPEN") : "INFO",
        resolutionNote: resObj ? resObj.note : "",
      };
      registry.push(item);
      if (blocking && !resolved) openBlocking.push(item);
    }

    const criticReports = Array.isArray(run.criticReports) ? run.criticReports : [];
    if (criticReports.length === 0 && !run.allowSensorsOnly) {
      protocolViolations.push(`P2/P4 violation on ${screenId} (${viewport}): no blind critic reports attached.`);
    }

    for (const cr of criticReports) {
      const role = cr.role || "critic";
      if (!cr.observations || !Array.isArray(cr.observations.eyeOrder) || cr.observations.eyeOrder.length === 0) {
        protocolViolations.push(`P2 violation on ${screenId} by role "${role}": missing Describe-First observations.`);
      }
      const cFindings = Array.isArray(cr.findings) ? cr.findings : [];
      for (const cf of cFindings) {
        const key = `${screenId}:${role}:${cf.id || cf.zone || "finding"}`;
        const blocking = isBlockingSeverity(cf.severity);
        const resolved = isResolved(key, resolutions) || (cf.id && isResolved(cf.id, resolutions));
        const resObj = resolutions[key] || (cf.id && resolutions[cf.id]) || null;
        const item = {
          key,
          source: `critic:${role}`,
          screenId,
          viewport,
          severity: cf.severity || "Major",
          zone: cf.zone || "-",
          description: cf.issue ? `${cf.issue}${cf.whyItHurtsJTBD ? ` (JTBD: ${cf.whyItHurtsJTBD})` : ""}` : "",
          status: blocking ? (resolved ? resObj.status : "OPEN") : "MINOR",
          resolutionNote: resObj ? resObj.note : "",
        };
        registry.push(item);
        if (blocking && !resolved) openBlocking.push(item);
      }
    }
  }

  const status = openBlocking.length === 0 && protocolViolations.length === 0 ? "PASS" : "FAIL";

  return {
    status,
    summary: {
      totalRuns: runs.length,
      totalFindings: registry.length,
      openBlockingCount: openBlocking.length,
      protocolViolationCount: protocolViolations.length,
    },
    protocolViolations,
    openBlocking,
    registry,
    uncoveredScope: normalizedUncovered,
  };
}

export function formatRegistryMarkdown(verdict) {
  const lines = [
    `# Visual Gate Audit Registry`,
    ``,
    `- **Verdict:** \`${verdict.status}\``,
    `- **Open Blocker/Major Findings:** ${verdict.summary.openBlockingCount}`,
    `- **Protocol Violations:** ${verdict.summary.protocolViolationCount}`,
    `- **Total Findings Recorded:** ${verdict.summary.totalFindings}`,
    ``,
  ];

  if (verdict.protocolViolations.length > 0) {
    lines.push(`## Protocol Violations`);
    for (const v of verdict.protocolViolations) lines.push(`- ${v}`);
    lines.push(``);
  }

  lines.push(`## Findings Registry`);
  lines.push(`| Screen | Viewport | Source | Severity | Zone | Description | Status | Resolution |`);
  lines.push(`|---|---|---|---|---|---|---|---|`);
  for (const r of verdict.registry) {
    const cleanDesc = String(r.description).replace(/\|/g, "\\|").replace(/\n/g, " ");
    const cleanNote = String(r.resolutionNote || "-").replace(/\|/g, "\\|").replace(/\n/g, " ");
    lines.push(`| ${r.screenId} | ${r.viewport} | ${r.source} | ${r.severity} | ${r.zone} | ${cleanDesc} | ${r.status} | ${cleanNote} |`);
  }
  lines.push(``);
  lines.push(`## Не покрыто гейтом`);
  if (verdict.uncoveredScope.length === 0) {
    lines.push(`- (Нарушение П5: область непокрытия не указана)`);
  } else {
    for (const item of verdict.uncoveredScope) {
      lines.push(`- ${item}`);
    }
  }
  lines.push(``);
  return lines.join("\n");
}
