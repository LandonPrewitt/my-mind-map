import assert from "node:assert/strict";
import test from "node:test";
import {
  DETAILS_PANEL_SHORTCUT_KEY,
  DETAILS_PANEL_STORAGE_KEY,
  readDetailsPanelOpen,
  shouldToggleDetailsPanel,
  writeDetailsPanelOpen,
  type PanelStorage,
} from "../src/engine/panelState";

function memoryStorage(initial: Record<string, string> = {}): PanelStorage & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, value);
    },
  };
}

test("readDetailsPanelOpen defaults to true when unset or storage is unavailable", () => {
  assert.equal(readDetailsPanelOpen(undefined), true);
  assert.equal(readDetailsPanelOpen(memoryStorage()), true);
  assert.equal(readDetailsPanelOpen(memoryStorage({ [DETAILS_PANEL_STORAGE_KEY]: "unexpected" })), true);

  const broken: PanelStorage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  assert.equal(readDetailsPanelOpen(broken), true);
  assert.doesNotThrow(() => writeDetailsPanelOpen(false, broken));
});

test("writeDetailsPanelOpen and readDetailsPanelOpen persist collapsed and expanded states", () => {
  const storage = memoryStorage();
  writeDetailsPanelOpen(false, storage);
  assert.equal(storage.data.get(DETAILS_PANEL_STORAGE_KEY), "false");
  assert.equal(readDetailsPanelOpen(storage), false);

  writeDetailsPanelOpen(true, storage);
  assert.equal(storage.data.get(DETAILS_PANEL_STORAGE_KEY), "true");
  assert.equal(readDetailsPanelOpen(storage), true);
});

test("shouldToggleDetailsPanel triggers only on unmodified ] outside dialogs, drags, and editable targets", () => {
  const idle = { isDragging: false, hasModal: false, isEditableTarget: false };

  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY }, idle), true);
  assert.equal(shouldToggleDetailsPanel({ key: "[" }, idle), false);
  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY, repeat: true }, idle), false);
  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY, defaultPrevented: true }, idle), false);
  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY, isComposing: true }, idle), false);
  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY, ctrlKey: true }, idle), false);
  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY, metaKey: true }, idle), false);
  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY, altKey: true }, idle), false);
  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY, shiftKey: true }, idle), false);

  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY }, { ...idle, isDragging: true }), false);
  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY }, { ...idle, hasModal: true }), false);
  assert.equal(shouldToggleDetailsPanel({ key: DETAILS_PANEL_SHORTCUT_KEY }, { ...idle, isEditableTarget: true }), false);
});
