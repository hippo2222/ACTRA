/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach } from "vitest";
import fs from "fs";
import path from "path";

function loadScript(filePath) {
  return fs.readFileSync(path.resolve(process.cwd(), filePath), "utf8");
}

describe("TestUI image-option lightbox", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    window.eval(loadScript("frontend/TestUI/TestUI.question.js"));
  });

  it("renders up to three question images and opens the selected one in the viewer", () => {
    const main = document.createElement("div");
    document.body.appendChild(main);

    const state = {
      questions: [{ id: "q1", text: "Review the images", index: 0 }],
      rawQuestions: [
        {
          type: "single_choice",
          images: [
            { asset_id: "asset_question_1", path: "legacy/one.png" },
            { asset_url: "/images/question-two.png" },
            "legacy/question-three.png",
            { asset_id: "asset_question_4" },
          ],
          answers: [],
        },
      ],
      currentIndex: 0,
      answers: {},
      selections: {},
      questionResults: {},
      flags: {},
      isOpenMode: true,
      mode: "answering",
    };

    const renderer = window.TestUIQuestion.createQuestionRenderer(state, main);
    renderer.renderQuestionView();

    const images = Array.from(main.querySelectorAll("img"));
    expect(images).toHaveLength(3);
    expect(images[0].getAttribute("src")).toBe("/api/assets/asset_question_1/content");
    expect(images[1].getAttribute("src")).toBe("/images/question-two.png");
    expect(images[2].getAttribute("src")).toBe("/api/local-image?path=legacy%2Fquestion-three.png");

    images[1].click();
    const lightboxImg = document.body.lastElementChild.querySelector("img");
    expect(lightboxImg.getAttribute("src")).toBe("/images/question-two.png");
  });

  it("opens image answers in a viewer with zoom controls", () => {
    const main = document.createElement("div");
    document.body.appendChild(main);

    const state = {
      questions: [{ id: "q1", text: "Pick the correct image", index: 0 }],
      rawQuestions: [
        {
          type: "single_choice",
          answers: [
            {
              text: "Image option",
              image_url: "/images/option.png",
              correct: true,
            },
          ],
        },
      ],
      currentIndex: 0,
      answers: {},
      selections: {},
      questionResults: {},
      flags: {},
      isOpenMode: true,
      mode: "answering",
    };

    const renderer = window.TestUIQuestion.createQuestionRenderer(state, main);
    renderer.renderQuestionView();

    const openViewerButton = main.querySelector(
      'button[data-testui="image-option-zoom"][aria-label="Увеличить изображение"]'
    );
    expect(openViewerButton).toBeTruthy();
    expect(openViewerButton.parentElement?.querySelector("img")).toBeTruthy();

    openViewerButton.click();

    const lightboxImg = document.body.lastElementChild.querySelector("img");
    Object.defineProperty(lightboxImg, "naturalWidth", {
      configurable: true,
      value: 1600,
    });
    Object.defineProperty(lightboxImg, "naturalHeight", {
      configurable: true,
      value: 900,
    });
    lightboxImg.dispatchEvent(new window.Event("load"));

    const zoomIn = document.querySelector('button[aria-label="Zoom in"]');
    const zoomOut = document.querySelector('button[aria-label="Zoom out"]');
    const fit = document.querySelector('button[aria-label="Fit to screen"]');
    const close = document.querySelector(
      'button[aria-label="Close image viewer"]'
    );

    expect(zoomIn).toBeTruthy();
    expect(zoomOut).toBeTruthy();
    expect(fit).toBeTruthy();
    expect(close).toBeTruthy();
    expect(document.body.textContent).toContain("100%");

    zoomIn.click();
    expect(document.body.textContent).toContain("115%");
  });

  it("resolves asset-backed answer images through the canonical asset content URL", () => {
    const main = document.createElement("div");
    document.body.appendChild(main);

    const state = {
      questions: [{ id: "q1", text: "Pick the correct image", index: 0 }],
      rawQuestions: [
        {
          type: "single_choice",
          answers: [
            {
              text: "Image option",
              image_asset_id: "asset_testui_1",
              correct: true,
            },
          ],
        },
      ],
      currentIndex: 0,
      answers: {},
      selections: {},
      questionResults: {},
      flags: {},
      isOpenMode: true,
      mode: "answering",
    };

    const renderer = window.TestUIQuestion.createQuestionRenderer(state, main);
    renderer.renderQuestionView();

    const image = main.querySelector("img");
    expect(image).toBeTruthy();
    expect(image.getAttribute("src")).toBe("/api/assets/asset_testui_1/content");
  });

  it("prefers canonical asset refs over legacy image_path in TestUI answers", () => {
    const main = document.createElement("div");
    document.body.appendChild(main);

    const state = {
      questions: [{ id: "q1", text: "Pick the correct image", index: 0 }],
      rawQuestions: [
        {
          type: "single_choice",
          answers: [
            {
              text: "Image option",
              image_asset_id: "asset_testui_2",
              image_path: "legacy/option.png",
              correct: true,
            },
          ],
        },
      ],
      currentIndex: 0,
      answers: {},
      selections: {},
      questionResults: {},
      flags: {},
      isOpenMode: true,
      mode: "answering",
    };

    const renderer = window.TestUIQuestion.createQuestionRenderer(state, main);
    renderer.renderQuestionView();

    const image = main.querySelector("img");
    expect(image).toBeTruthy();
    expect(image.getAttribute("src")).toBe("/api/assets/asset_testui_2/content");
  });
});
