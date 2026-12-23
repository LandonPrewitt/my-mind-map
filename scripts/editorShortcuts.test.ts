import assert from "node:assert/strict";
import test from "node:test";
import { shouldExitEditModeOnEscape } from "../src/engine/editorShortcuts";

const activeState = {
  disabled: false,
  hasBlockingOverlay: false,
};

test("shouldExitEditModeOnEscape allows a plain Escape press when form is active", () => {
  assert.equal(shouldExitEditModeOnEscape({ key: "Escape" }, activeState), true);
});

test("shouldExitEditModeOnEscape ignores non-Escape keys", () => {
  assert.equal(shouldExitEditModeOnEscape({ key: "Enter" }, activeState), false);
  assert.equal(shouldExitEditModeOnEscape({ key: "Tab" }, activeState), false);
  assert.equal(shouldExitEditModeOnEscape({ key: "a" }, activeState), false);
});

test("shouldExitEditModeOnEscape ignores defaultPrevented, repeat, and IME composition", () => {
  assert.equal(
    shouldExitEditModeOnEscape({ key: "Escape", defaultPrevented: true }, activeState),
    false,
  );
  assert.equal(
    shouldExitEditModeOnEscape({ key: "Escape", repeat: true }, activeState),
    false,
  );
  assert.equal(
    shouldExitEditModeOnEscape({ key: "Escape", isComposing: true }, activeState),
    false,
  );
});

test("shouldExitEditModeOnEscape ignores modified Escape chords", () => {
  assert.equal(shouldExitEditModeOnEscape({ key: "Escape", altKey: true }, activeState), false);
  assert.equal(shouldExitEditModeOnEscape({ key: "Escape", ctrlKey: true }, activeState), false);
  assert.equal(shouldExitEditModeOnEscape({ key: "Escape", metaKey: true }, activeState), false);
  assert.equal(shouldExitEditModeOnEscape({ key: "Escape", shiftKey: true }, activeState), false);
});

test("shouldExitEditModeOnEscape respects disabled state and blocking overlays", () => {
  assert.equal(
    shouldExitEditModeOnEscape({ key: "Escape" }, { disabled: true, hasBlockingOverlay: false }),
    false,
  );
  assert.equal(
    shouldExitEditModeOnEscape({ key: "Escape" }, { disabled: false, hasBlockingOverlay: true }),
    false,
  );
});
