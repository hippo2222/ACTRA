import { describe, it, expect, vi } from "vitest";
import { JSDOM } from "jsdom";
import fs from "fs";
import path from "path";

function loadScript(filePath) {
    return fs.readFileSync(path.resolve(process.cwd(), filePath), "utf8");
}

function setupDom() {
    const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>", {
        url: "http://localhost",
        runScripts: "dangerously",
        resources: "usable"
    });

    global.window = dom.window;
    global.document = dom.window.document;
    global.HTMLElement = dom.window.HTMLElement;
    global.Node = dom.window.Node;
    global.File = dom.window.File;

    dom.window.fetch = vi.fn();
    dom.window.alert = vi.fn();
    dom.window.confirm = vi.fn(() => true);
    dom.window.__CLICK_EDITOR_AUTO_INIT_DISABLED__ = true;
    dom.window.__DRAW_EDITOR_AUTO_INIT_DISABLED__ = true;

    dom.window.HTMLCanvasElement.prototype.getContext = () => ({
        drawImage: vi.fn(),
        clearRect: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
        fill: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        measureText: () => ({ width: 0 }),
    });

    dom.window.eval(loadScript("frontend/Editor/undo_manager.js") + "\n;window.UndoManager = UndoManager;");
    dom.window.eval(loadScript("frontend/Editor/click_editor_helpers.js"));
    dom.window.wt = (key, fallback) => fallback;
    dom.window.eval(loadScript("frontend/Editor/base_editor.js") + "\n;window.BaseEditor = BaseEditor;");
    dom.window.eval(loadScript("frontend/Editor/autosave_manager.js") + "\n;window.AutoSaveManager = AutoSaveManager;");
    dom.window.eval(loadScript("frontend/Editor/click_editor.js") + "\n;window.ClickEditor = ClickEditor;");
    dom.window.eval(loadScript("frontend/Editor/draw_editor.js") + "\n;window.DrawEditor = DrawEditor;");

    return dom;
}

const dom = setupDom();
const ClickEditor = dom.window.ClickEditor;
const DrawEditor = dom.window.DrawEditor;

describe("DrawEditor clipboard image paste", () => {
    it("routes pasted image directly to handleMainImageUpload", async () => {
        const initSpy = vi.spyOn(DrawEditor.prototype, "init").mockImplementation(() => Promise.resolve());
        const editor = new DrawEditor();
        initSpy.mockRestore();

        const uploadSpy = vi.spyOn(editor, "handleMainImageUpload").mockResolvedValue(true);
        const file = new dom.window.File([new Uint8Array([1, 2, 3])], "pasted.png", { type: "image/png" });

        const mockEvent = {
            preventDefault: vi.fn(),
            clipboardData: {
                items: [
                    {
                        kind: "file",
                        type: "image/png",
                        getAsFile: () => file
                    }
                ]
            }
        };

        await editor.handleClipboardPaste(mockEvent);

        expect(mockEvent.preventDefault).toHaveBeenCalled();
        expect(uploadSpy).toHaveBeenCalledTimes(1);
        expect(uploadSpy.mock.calls[0][0].target.files[0]).toBe(file);
    });
});

describe("ClickEditor clipboard image paste", () => {
    it("routes pasted image to handleMainImageUpload when focus is outside additional-textarea", async () => {
        const initSpy = vi.spyOn(ClickEditor.prototype, "init").mockImplementation(() => Promise.resolve());
        const editor = new ClickEditor();
        initSpy.mockRestore();

        const uploadSpy = vi.spyOn(editor, "handleMainImageUpload").mockResolvedValue(true);
        const additionalUploadSpy = vi.spyOn(editor, "handleAdditionalImageUpload").mockResolvedValue(true);
        const file = new dom.window.File([new Uint8Array([1, 2, 3])], "pasted.png", { type: "image/png" });

        const mockEvent = {
            preventDefault: vi.fn(),
            target: dom.window.document.createElement("div"),
            clipboardData: {
                items: [
                    {
                        kind: "file",
                        type: "image/png",
                        getAsFile: () => file
                    }
                ]
            }
        };

        await editor.handleClipboardPaste(mockEvent);

        expect(mockEvent.preventDefault).toHaveBeenCalled();
        expect(uploadSpy).toHaveBeenCalledTimes(1);
        expect(uploadSpy.mock.calls[0][0].target.files[0]).toBe(file);
        expect(additionalUploadSpy).not.toHaveBeenCalled();
    });

    it("routes pasted image to handleAdditionalImageUpload when focus is inside additional-textarea", async () => {
        const initSpy = vi.spyOn(ClickEditor.prototype, "init").mockImplementation(() => Promise.resolve());
        const editor = new ClickEditor();
        initSpy.mockRestore();

        const uploadSpy = vi.spyOn(editor, "handleMainImageUpload").mockResolvedValue(true);
        const additionalUploadSpy = vi.spyOn(editor, "handleAdditionalImageUpload").mockResolvedValue(true);
        const file = new dom.window.File([new Uint8Array([1, 2, 3])], "pasted.png", { type: "image/png" });

        const textarea = dom.window.document.createElement("textarea");
        textarea.id = "additional-textarea";
        dom.window.document.body.appendChild(textarea);

        const mockEvent = {
            preventDefault: vi.fn(),
            target: textarea,
            clipboardData: {
                items: [
                    {
                        kind: "file",
                        type: "image/png",
                        getAsFile: () => file
                    }
                ]
            }
        };

        await editor.handleClipboardPaste(mockEvent);

        expect(mockEvent.preventDefault).toHaveBeenCalled();
        expect(additionalUploadSpy).toHaveBeenCalledTimes(1);
        expect(additionalUploadSpy.mock.calls[0][0].target.files[0]).toBe(file);
        expect(uploadSpy).not.toHaveBeenCalled();

        dom.window.document.body.removeChild(textarea);
    });

    it("ignores clipboard image paste for main canvas when in error_detection mode", async () => {
        const initSpy = vi.spyOn(ClickEditor.prototype, "init").mockImplementation(() => Promise.resolve());
        const editor = new ClickEditor();
        initSpy.mockRestore();

        editor.errorDetection = { enabled: true, mode: "text_errors" };
        const uploadSpy = vi.spyOn(editor, "handleMainImageUpload").mockResolvedValue(true);
        const file = new dom.window.File([new Uint8Array([1, 2, 3])], "pasted.png", { type: "image/png" });

        const mockEvent = {
            preventDefault: vi.fn(),
            target: dom.window.document.createElement("div"),
            clipboardData: {
                items: [{ kind: "file", type: "image/png", getAsFile: () => file }]
            }
        };

        await editor.handleClipboardPaste(mockEvent);

        expect(uploadSpy).not.toHaveBeenCalled();
    });
});

describe("ClickEditor image replacement confirmation & resize (Variant B)", () => {
    function createEditorWithExistingImage({ oldWidth = 400, oldHeight = 200, annotations = [] } = {}) {
        const initSpy = vi.spyOn(ClickEditor.prototype, "init").mockImplementation(() => Promise.resolve());
        const editor = new ClickEditor();
        initSpy.mockRestore();

        editor.task = {
            metadata: { id: "t1" },
            task_data: {
                meta: { module: "m1", topic: "top1" },
                content: {
                    image: "images/old.png",
                    annotations: JSON.parse(JSON.stringify(annotations))
                },
                settings: {}
            }
        };
        editor.annotations = JSON.parse(JSON.stringify(annotations));
        editor.img = { naturalWidth: oldWidth, naturalHeight: oldHeight };
        editor.renderUI = vi.fn();
        editor.markUnsaved = vi.fn();
        editor.showToast = vi.fn();
        editor.updateStatusBadge = vi.fn();
        editor.syncRequiredCorrectThreshold = vi.fn();
        editor.updateUndoRedoButtons = vi.fn();
        editor.resetVertexEditingState = vi.fn();
        editor.syncDrawingActiveState = vi.fn();
        editor.resolveEditorImagePreviewSrc = (ref) => (typeof ref === "string" ? ref : ref?.path || "");
        editor.serializeImageReference = (ref) => ref?.path || ref;
        editor.buildLiveContentSnapshot = () => ({
            image: editor.task.task_data.content.image,
            annotations: JSON.parse(JSON.stringify(editor.annotations))
        });
        editor.getTaskSettingsForSave = () => ({});
        editor.buildLiveAdditionalInfoState = () => ({ type: "none" });
        editor.serializeAdditionalInfo = () => null;
        return editor;
    }

    it("prompts on Ctrl+V when image exists with 0 annotations and aborts upload on Cancel", async () => {
        const editor = createEditorWithExistingImage({ annotations: [] });
        editor.readImageFileDimensions = vi.fn().mockResolvedValue({ width: 400, height: 200 });
        dom.window.fetch.mockReset();

        const file = new dom.window.File([new Uint8Array([1, 2, 3])], "new.png", { type: "image/png" });
        const uploadPromise = editor.handleMainImageUpload({ target: { files: [file], value: "x" }, source: "paste" }, { source: "paste" });

        await new Promise((r) => setTimeout(r, 10));
        const modal = dom.window.document.getElementById("click-image-replace-modal");
        expect(modal).not.toBeNull();
        expect(modal.querySelector("#click-replace-preserve-annotations")).toBeNull();

        modal.querySelector('[data-role="cancel"]').click();
        await uploadPromise;

        expect(dom.window.fetch).not.toHaveBeenCalled();
        expect(editor.task.task_data.content.image).toBe("images/old.png");
    });

    it("defaults preserve checkbox to checked on proportional resize, scales annotations, and supports Undo", async () => {
        const originalAnnotations = [
            { type: "polygon", label: "A", points: [[100, 50], [200, 50], [200, 150]] }
        ];
        const editor = createEditorWithExistingImage({ oldWidth: 400, oldHeight: 200, annotations: originalAnnotations });
        editor.readImageFileDimensions = vi.fn().mockResolvedValue({ width: 800, height: 400 });
        dom.window.fetch.mockReset();
        dom.window.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({ ok: true, path: "images/new_2x.png" })
        });

        const file = new dom.window.File([new Uint8Array([1, 2, 3])], "new_2x.png", { type: "image/png" });
        const uploadPromise = editor.handleMainImageUpload({ target: { files: [file], value: "x" } }, { source: "button" });

        await new Promise((r) => setTimeout(r, 10));
        const modal = dom.window.document.getElementById("click-image-replace-modal");
        expect(modal).not.toBeNull();
        const checkbox = modal.querySelector("#click-replace-preserve-annotations");
        expect(checkbox.checked).toBe(true);
        expect(modal.querySelector("#click-replace-resize-modes").classList.contains("hidden")).toBe(true);

        modal.querySelector('[data-role="confirm"]').click();
        await uploadPromise;

        expect(editor.task.task_data.content.image).toBe("images/new_2x.png");
        expect(editor.annotations[0].points).toEqual([[200, 100], [400, 100], [400, 300]]);

        // Undo restores old image and original unscaled coordinates
        expect(editor.undoManager.canUndo()).toBe(true);
        editor.performUndo();
        expect(editor.task.task_data.content.image).toBe("images/old.png");
        expect(editor.annotations[0].points).toEqual([[100, 50], [200, 50], [200, 150]]);
    });

    it("defaults preserve checkbox to unchecked on aspect mismatch, reveals mode picker when toggled, and applies contain mode", async () => {
        const originalAnnotations = [
            { type: "polygon", label: "Sq", points: [[200, 100], [400, 100], [400, 300], [200, 300]] }
        ];
        const editor = createEditorWithExistingImage({ oldWidth: 1000, oldHeight: 500, annotations: originalAnnotations });
        editor.readImageFileDimensions = vi.fn().mockResolvedValue({ width: 500, height: 500 });
        dom.window.fetch.mockReset();
        dom.window.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({ ok: true, path: "images/square.png" })
        });

        const file = new dom.window.File([new Uint8Array([1, 2, 3])], "square.png", { type: "image/png" });
        const uploadPromise = editor.handleMainImageUpload({ target: { files: [file], value: "x" }, source: "paste" }, { source: "paste" });

        await new Promise((r) => setTimeout(r, 10));
        const modal = dom.window.document.getElementById("click-image-replace-modal");
        const checkbox = modal.querySelector("#click-replace-preserve-annotations");
        const modesBox = modal.querySelector("#click-replace-resize-modes");
        expect(checkbox.checked).toBe(false);
        expect(modesBox.classList.contains("hidden")).toBe(true);

        // User checks preserve -> radio modes become visible -> picks 'contain'
        checkbox.checked = true;
        checkbox.dispatchEvent(new dom.window.Event("change"));
        expect(modesBox.classList.contains("hidden")).toBe(false);
        const containRadio = modal.querySelector('input[name="click-replace-resize-mode"][value="contain"]');
        containRadio.checked = true;

        modal.querySelector('[data-role="confirm"]').click();
        await uploadPromise;

        expect(editor.task.task_data.content.image).toBe("images/square.png");
        expect(editor.annotations[0].points).toEqual([[100, 175], [200, 175], [200, 275], [100, 275]]);
    });

    it("clears annotations and syncs required_correct when preserve checkbox stays unchecked", async () => {
        const originalAnnotations = [
            { type: "polygon", label: "Sq", points: [[200, 100], [400, 100], [400, 300]] }
        ];
        const editor = createEditorWithExistingImage({ oldWidth: 1000, oldHeight: 500, annotations: originalAnnotations });
        editor.readImageFileDimensions = vi.fn().mockResolvedValue({ width: 500, height: 500 });
        dom.window.fetch.mockReset();
        dom.window.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({ ok: true, path: "images/new_clear.png" })
        });

        const file = new dom.window.File([new Uint8Array([1, 2, 3])], "new_clear.png", { type: "image/png" });
        const uploadPromise = editor.handleMainImageUpload({ target: { files: [file], value: "x" } }, { source: "button" });

        await new Promise((r) => setTimeout(r, 10));
        const modal = dom.window.document.getElementById("click-image-replace-modal");
        expect(modal.querySelector("#click-replace-preserve-annotations").checked).toBe(false);
        modal.querySelector('[data-role="confirm"]').click();
        await uploadPromise;

        expect(editor.annotations).toEqual([]);
        expect(editor.syncRequiredCorrectThreshold).toHaveBeenCalledWith({ clampToMax: true });
    });
});
