/* @vitest-environment jsdom */

import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import fs from "fs";
import path from "path";

const code = fs.readFileSync(
  path.resolve(process.cwd(), "frontend/SequenceUI/ImageLabelUI.web.js"),
  "utf8"
);

let ImageLabelUI;

function renderImageLabeling(taskOverrides = {}) {
  const container = document.getElementById("task-content");
  
  const baseTask = {
    id: "task_6b008145",
    type: "image_labeling",
    content: {
      image: "modules/proverka_skhem/topics/proverochka/tasks/task_6b008145/images/image.png",
      zones: [
        {
          color: "#f2f2f2",
          id: "zone_1",
          label: "Fibula",
          rect: { x: 10, y: 10, width: 20, height: 10 }
        },
        {
          color: "#6366f1",
          id: "zone_2",
          label: "Patella",
          rect: { x: 30, y: 30, width: 20, height: 10 }
        }
      ]
    },
    settings: {
      difficulty: 1,
      allow_hints: false
    }
  };

  const task = {
    ...baseTask,
    ...taskOverrides,
    content: {
      ...baseTask.content,
      ...(taskOverrides.content || {})
    },
    settings: {
      ...baseTask.settings,
      ...(taskOverrides.settings || {})
    }
  };

  ImageLabelUI.render(container, task);
  return container;
}

beforeAll(() => {
  window.requestAnimationFrame = window.requestAnimationFrame || ((cb) => {
    cb();
    return 1;
  });
  global.requestAnimationFrame = window.requestAnimationFrame;
  
  // Eval code and attach to window
  window.eval(`${code}\n;window.ImageLabelUI = ImageLabelUI;`);
  ImageLabelUI = window.ImageLabelUI;
});

describe("ImageLabelUI render stability", () => {
  beforeEach(() => {
    document.body.innerHTML = `<div id="task-content"></div>`;
  });

  it("successfully renders base structure (image, viewport, zoom controls)", () => {
    const container = renderImageLabeling();
    
    // Check main workspace and viewport elements
    const workspace = container.querySelector('#player-workspace');
    const viewport = container.querySelector('#player-viewport');
    const canvasContainer = container.querySelector('#player-canvas-container');
    const img = container.querySelector('#player-main-image');
    
    expect(workspace).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(canvasContainer).not.toBeNull();
    expect(img).not.toBeNull();
    expect(img.src).toContain("local-image?path=");
  });

  it("renders zoom controls with reset button", () => {
    const container = renderImageLabeling();
    
    const zoomIn = container.querySelector('#p-zoom-in');
    const zoomOut = container.querySelector('#p-zoom-out');
    const zoomReset = container.querySelector('#p-zoom-reset');
    const zoomValue = container.querySelector('#p-zoom-value');
    
    expect(zoomIn).not.toBeNull();
    expect(zoomOut).not.toBeNull();
    expect(zoomReset).not.toBeNull();
    expect(zoomValue).not.toBeNull();
  });

  it("renders right sidebar labels pool in difficulty 1", () => {
    const container = renderImageLabeling({
      settings: { difficulty: 1 }
    });
    
    const img = container.querySelector('#player-main-image');
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 900, configurable: true });
    img.dispatchEvent(new window.Event('load'));
    
    const pool = container.querySelector('#labels-pool');
    expect(pool).not.toBeNull();
    
    // Check that we have two cards in the pool
    const cards = pool.querySelectorAll('[data-label-id]');
    expect(cards.length).toBe(2);
    
    const labels = Array.from(cards).map(c => c.getAttribute('data-label-val'));
    expect(labels).toContain("Fibula");
    expect(labels).toContain("Patella");
  });

  it("successfully executes onImageReady with naturalWidth resolution", () => {
    const container = renderImageLabeling();
    const img = container.querySelector('#player-main-image');
    
    // Simulate image loaded properties
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 900, configurable: true });
    
    // Dispatch load event
    const loadEvent = new window.Event('load');
    img.dispatchEvent(loadEvent);
    
    const canvasContainer = container.querySelector('#player-canvas-container');
    expect(canvasContainer.style.width).toBe("1200px");
    expect(canvasContainer.style.height).toBe("900px");
    
    // Verify interactive zones are created
    const zones = canvasContainer.querySelectorAll('.player-zone-overlay');
    expect(zones.length).toBe(2);
    expect(zones[0].style.left).toBe("10%");
    expect(zones[1].style.left).toBe("30%");
    expect(zones[0].style.width).toBe("20%");
    expect(zones[0].style.height).toBe("10%");
  });

  it("keeps slot geometry strictly fixed and prevents stretching when long labels are assigned", () => {
    const container = renderImageLabeling({
      content: {
        zones: [
          {
            color: "#6366f1",
            id: "zone_lad",
            label: "Диагональная ветвь левой передней артерии",
            rect: { x: 15, y: 25, width: 22, height: 8 }
          }
        ]
      }
    });
    const img = container.querySelector('#player-main-image');
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 900, configurable: true });
    img.dispatchEvent(new window.Event('load'));

    const overlay = container.querySelector('[data-zone-id="zone_lad"]');
    expect(overlay).not.toBeNull();
    // Empty state dimensions
    expect(overlay.style.width).toBe("22%");
    expect(overlay.style.height).toBe("8%");
    expect(overlay.style.maxWidth).toBe("22%");
    expect(overlay.style.maxHeight).toBe("8%");

    // Assign long label
    ImageLabelUI.restoreInput({
      answers: {
        zone_lad: "Диагональная ветвь левой передней артерии"
      }
    });

    const updatedOverlay = container.querySelector('[data-zone-id="zone_lad"]');
    // Verify it NEVER stretched
    expect(updatedOverlay.style.width).toBe("22%");
    expect(updatedOverlay.style.height).toBe("8%");
    expect(updatedOverlay.style.maxWidth).toBe("22%");
    expect(updatedOverlay.style.maxHeight).toBe("8%");

    const labelSpan = updatedOverlay.querySelector('.zone-plate-text');
    expect(labelSpan).not.toBeNull();
    expect(labelSpan.textContent).toBe("Диагональная ветвь левой передней артерии");
    expect(updatedOverlay.title).toBe("Диагональная ветвь левой передней артерии");
  });

  it("prevents input from stretching slot geometry in difficulty 2", () => {
    const container = renderImageLabeling({
      settings: { difficulty: 2 },
      content: {
        zones: [
          {
            color: "#6366f1",
            id: "zone_rca",
            label: "Правая коронарная артерия",
            rect: { x: 50, y: 30, width: 18, height: 7 }
          }
        ]
      }
    });
    const img = container.querySelector('#player-main-image');
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 900, configurable: true });
    img.dispatchEvent(new window.Event('load'));

    const overlay = container.querySelector('[data-zone-id="zone_rca"]');
    expect(overlay.style.width).toBe("18%");
    expect(overlay.style.height).toBe("7%");

    const input = overlay.querySelector('.player-zone-input');
    expect(input).not.toBeNull();

    // Type long text
    input.value = "Очень длинное медицинское название коронарной артерии";
    input.dispatchEvent(new window.Event('input'));

    // Verify slot did NOT stretch
    expect(overlay.style.width).toBe("18%");
    expect(overlay.style.height).toBe("7%");
    expect(overlay.style.maxWidth).toBe("18%");
    expect(overlay.style.maxHeight).toBe("7%");
  });

  it("switches difficulty 2 sidebar to results mode with score summary and hides input progress bar after check", () => {
    const container = renderImageLabeling({
      settings: { difficulty: 2 },
      content: {
        prompt: "Введите названия органелл",
        zones: [
          { color: "#6366f1", id: "z1", label: "Ядро", rect: { x: 10, y: 10, width: 20, height: 10 } },
          { color: "#10b981", id: "z2", label: "Митохондрия", rect: { x: 40, y: 30, width: 20, height: 10 } },
        ],
      },
    });
    const img = container.querySelector('#player-main-image');
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 900, configurable: true });
    img.dispatchEvent(new window.Event('load'));

    ImageLabelUI.applyCheckFeedback({
      success: false,
      details: {
        zone_results: {
          z1: { status: "correct", expected: "Ядро" },
          z2: { status: "incorrect", expected: "Митохондрия" },
        },
      },
    });

    const sidebar = container.querySelector('#lvl2-sidebar');
    expect(sidebar.querySelector('h3')?.textContent).toContain("Результаты по меткам");
    expect(sidebar.querySelector('[data-imagelabel-role="sidebar-prompt"]')?.classList.contains("hidden")).toBe(true);
    expect(sidebar.querySelector('#lvl2-progress-counter')?.classList.contains("hidden")).toBe(true);
    expect(sidebar.querySelector('#lvl2-progress-track')?.classList.contains("hidden")).toBe(true);

    const summaryHeader = sidebar.querySelector('#lvl2-zones-summary-header');
    expect(summaryHeader).toBeTruthy();
    expect(summaryHeader.textContent).toContain("Верно: 1 из 2");
    expect(summaryHeader.textContent).toContain("50%");

    // Status badges anchor cleanly inside the zone's top-right corner instead of colliding outside
    const statusBadge = container.querySelector('.status-check-badge');
    expect(statusBadge).toBeTruthy();
    expect(statusBadge.style.top).toBe("3px");
    expect(statusBadge.style.right).toBe("3px");
    expect(statusBadge.style.left).toBe("auto");
  });

  it("renders narrowed pool sidebar with item counter and scroll affordance wrapper in difficulty 1", () => {
    const container = renderImageLabeling({
      settings: { difficulty: 1 },
      content: {
        zones: Array.from({ length: 8 }, (_, idx) => ({
          id: `z_${idx + 1}`,
          label: `Structure ${idx + 1}`,
          color: "#6366f1",
          rect: { x: 5 + (idx % 4) * 22, y: idx < 4 ? 10 : 60, width: 18, height: 14 },
        })),
      },
    });
    const img = container.querySelector('#player-main-image');
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 900, configurable: true });
    img.dispatchEvent(new window.Event('load'));

    const aside = container.querySelector('aside');
    expect(aside?.className).toContain("w-[288px]");
    expect(container.querySelector('#labels-pool-count')?.textContent).toBe("8");
    expect(container.querySelector('.il-pool-scroll-wrap')).toBeTruthy();
    expect(container.querySelector('#labels-pool')?.className).toContain("il-scroll-visible");
  });
});
