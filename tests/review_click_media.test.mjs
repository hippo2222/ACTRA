import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const mediaSrc = fs.readFileSync(
  path.join(root, "frontend/assets/review-click-media.js"),
  "utf8"
);
const s2ResultsJs = fs.readFileSync(
  path.join(root, "frontend/assets/s2-results.js"),
  "utf8"
);
const s2ResultsCss = fs.readFileSync(
  path.join(root, "frontend/assets/s2-results.css"),
  "utf8"
);
const s3IndexHtml = fs.readFileSync(
  path.join(root, "frontend/S3/index.html"),
  "utf8"
);
const s3ResultsCss = fs.readFileSync(
  path.join(root, "frontend/assets/s3-results.css"),
  "utf8"
);

describe("Unified click comparison in S2/S3 error review", () => {
  it("exports createUnifiedClickComparisonReviewMediaItem", () => {
    expect(mediaSrc).toContain(
      "createUnifiedClickComparisonReviewMediaItem: createUnifiedClickComparisonReviewMediaItem"
    );
    expect(mediaSrc).toContain('card.setAttribute("data-review-click", "unified")');
  });

  it("renders targets as clean contours or dashed rings without numbered badge circles over polygons", () => {
    expect(mediaSrc).toContain('data-review-target-shape", "polygon"');
    expect(mediaSrc).toContain('data-review-target-shape", "point-ring"');
    expect(mediaSrc).toContain('ring.setAttribute("stroke-dasharray", "6 4")');
    expect(mediaSrc).not.toContain("const badgeCircle =");
    expect(mediaSrc).not.toContain("const badgeText =");
  });

  it("provides layer toggles for clicks and 3-state reference opacity (100% / 20% / off)", () => {
    expect(mediaSrc).toContain('clicksToggle.setAttribute("data-toggle-layer", "clicks")');
    expect(mediaSrc).toContain('refToggle.setAttribute("data-toggle-layer", "targets")');
    expect(mediaSrc).toContain("refMode = (refMode + 1) % 3;");
    expect(mediaSrc).toContain('targetLayer.style.opacity = "0.2";');
    expect(mediaSrc).toContain('targetLayer.style.display = "none";');
  });

  it("bounds image frame height and omits duplicate column titles", () => {
    expect(mediaSrc).toContain('frame.style.maxHeight = "480px";');
    expect(mediaSrc).not.toContain('title.textContent = isUser');
  });

  it("wires S2 and S3 modals to the unified click view", () => {
    expect(s2ResultsJs).toContain("s2-review-answers--unified");
    expect(s2ResultsJs).toContain("createUnifiedClickComparisonReviewMediaItem");
    expect(s3IndexHtml).toContain("s3-review-answers--unified");
    expect(s3IndexHtml).toContain("createUnifiedClickComparisonReviewMediaItem");
  });

  it("fixes S2/S3 review grid box-sizing and min-width to prevent horizontal overflow", () => {
    expect(s3ResultsCss).toContain(".s3-review-answers--unified");
    expect(s3ResultsCss).toContain(".s3-review-media-card--full");
    expect(s3ResultsCss).toContain("overflow-x: hidden;");
    expect(s3ResultsCss).toContain("min-width: 0;");
    expect(s2ResultsCss).toContain(".s2-review-answers--unified");
  });
});
