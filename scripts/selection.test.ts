import assert from "node:assert/strict";
import test from "node:test";
import {
  clusterClickAction,
  confirmDialogKeyAction,
  doubleClickTarget,
  isUnconnectedPair,
  quickDeleteTarget,
  selectedEntityId,
  shouldTriggerBackspaceDelete,
  toggleConcept,
} from "../src/engine/selection";
import { addRelationshipToBundle } from "../src/engine/mutations";
import { buildGraphModel } from "../src/engine/graphModel";
import { ConceptsFileSchema, SubjectSchema, validateDataset, type DatasetBundle } from "../src/schema";

test("Shift selects in order and ignores a third concept", () => {
  const single = toggleConcept("", "", "a");
  assert.deepEqual(single, ["a", ""]);
  const pair = toggleConcept(...single, "b");
  assert.deepEqual(pair, ["a", "b"]);
  assert.deepEqual(toggleConcept(...pair, "c"), pair);
});

test("Shift toggles either endpoint and never duplicates a concept", () => {
  assert.deepEqual(toggleConcept("a", "b", "a"), ["b", ""]);
  assert.deepEqual(toggleConcept("a", "b", "b"), ["a", ""]);
  assert.deepEqual(toggleConcept("a", "", "a"), ["", ""]);
});

test("Shift+click on a group picks it for connection while plain click filters", () => {
  assert.equal(clusterClickAction(false, false), "filter");
  assert.equal(clusterClickAction(false, true), "pick");
  assert.equal(clusterClickAction(true, false), "pick");
  assert.equal(clusterClickAction(true, true), "pick");
});

test("Shift+click pairs standalone nodes, groups, and grouped child nodes in any order", () => {
  // Standalone -> Shift+click group
  const standaloneFirst = selectedEntityId("anthropic", "", "");
  assert.deepEqual(toggleConcept(standaloneFirst, "", "ai-labs"), ["anthropic", "ai-labs"]);

  // Group selected via @group tag -> Shift+click standalone, child, or another group
  const groupFirst = selectedEntityId("stale-concept", "@ai-labs", "ai-labs");
  assert.equal(groupFirst, "ai-labs");
  assert.deepEqual(toggleConcept(groupFirst, "", "anthropic"), ["ai-labs", "anthropic"]);
  assert.deepEqual(toggleConcept(groupFirst, "", "open-ai"), ["ai-labs", "open-ai"]);
  assert.deepEqual(toggleConcept(groupFirst, "", "other-group"), ["ai-labs", "other-group"]);

  // Group selected via Shift+click (no @tag) -> Shift+click standalone
  const groupChosen = selectedEntityId("ai-labs", "", "ai-labs");
  assert.deepEqual(toggleConcept(groupChosen, "", "anthropic"), ["ai-labs", "anthropic"]);

  // Non-group tag filter ignores stale chosen concept
  const tagFiltered = selectedEntityId("anthropic", "#labs", "");
  assert.equal(tagFiltered, "");
  assert.deepEqual(toggleConcept(tagFiltered, "", "open-ai"), ["open-ai", ""]);
});

test("connecting a standalone node to a group validates and keeps the node outside the group", () => {
  const bundle: DatasetBundle = {
    subject: SubjectSchema.parse({
      schemaVersion: 1,
      slug: "ai-ecosystem",
      title: "AI Ecosystem",
      scope: "Test map",
      learningGoals: ["Connect standalone nodes and groups"],
      groups: [
        { id: "ai-labs", name: "AI Labs", color: "#d4b483", definition: "Organizations building frontier models." },
      ],
    }),
    concepts: ConceptsFileSchema.parse({
      concepts: [
        { id: "anthropic", name: "Anthropic", groupId: "", definition: "AI safety company." },
        { id: "open-ai", name: "Open AI", groupId: "ai-labs", definition: "AI research lab." },
      ],
    }),
    relationships: { relationships: [] },
    taxonomy: { categories: [] },
    layout: {
      mode: "manual",
      positions: {
        anthropic: { x: 0, y: -180 },
        "open-ai": { x: 0, y: 120 },
      },
    },
  };

  const next = addRelationshipToBundle(bundle, {
    from: "anthropic",
    to: "ai-labs",
    direction: "one",
    label: "competes with",
    explanation: "Anthropic is connected to the AI Labs group without being inside it.",
  });

  const validation = validateDataset(next);
  assert.equal(validation.ok, true);
  assert.deepEqual(validation.errors, []);
  assert.equal(next.concepts.concepts.find((c) => c.id === "anthropic")?.groupId, "");
  assert.equal(next.concepts.concepts.find((c) => c.id === "open-ai")?.groupId, "ai-labs");

  const model = buildGraphModel(next);
  assert.ok(model.boundsById.has("anthropic"));
  assert.ok(model.boundsById.has("ai-labs"));
  assert.equal(model.related("anthropic").length, 1);
  assert.equal(model.related("ai-labs").length, 1);
  assert.equal(isUnconnectedPair("anthropic", "ai-labs", model.related("anthropic")), false);
});

test("double-click focuses the same node with auto-focus off", () => {
  assert.equal(doubleClickTarget("a", "a", 2, true, false), "a");
  assert.equal(doubleClickTarget("a", "b", 2, true, false), "");
});

test("auto-focus can move the first node away before the second release", () => {
  assert.equal(doubleClickTarget("group", "", 2, true, true), "group");
  assert.equal(doubleClickTarget("a", "b", 2, true, true), "a");
});

test("single clicks, drags, background, Shift and path picks cannot start focus", () => {
  assert.equal(doubleClickTarget("a", "a", 1, true, true), "");
  assert.equal(doubleClickTarget("", "a", 2, true, true), "");
  assert.equal(doubleClickTarget("", "", 2, true, false), "");
  assert.equal(doubleClickTarget("a", "a", 2, false, true), "");
});

test("isUnconnectedPair is true only for two distinct nodes without a direct edge", () => {
  const edges = [
    { from: "eval", to: "hallucination" },
    { from: "llm", to: "hallucination" },
  ];
  assert.equal(isUnconnectedPair("hallucination", "overfitting", edges), true);
  assert.equal(isUnconnectedPair("overfitting", "hallucination", edges), true);
  assert.equal(isUnconnectedPair("hallucination", "overfitting", []), true);

  // Existing direct connection in either direction keeps normal pair behavior.
  assert.equal(isUnconnectedPair("eval", "hallucination", edges), false);
  assert.equal(isUnconnectedPair("hallucination", "eval", edges), false);

  // Single selection, cleared pair, or identical endpoints do not hide edges.
  assert.equal(isUnconnectedPair("hallucination", "", edges), false);
  assert.equal(isUnconnectedPair("", "overfitting", edges), false);
  assert.equal(isUnconnectedPair("hallucination", "hallucination", edges), false);
});

test("Backspace shortcut triggers only for an editable, unobstructed selection", () => {
  const ready = { canDelete: true, isDragging: false, hasModal: false, isEditableTarget: false };
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace" }, ready), true);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace", repeat: true }, ready), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Delete" }, ready), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace", metaKey: true }, ready), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace", ctrlKey: true }, ready), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace", altKey: true }, ready), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace", shiftKey: true }, ready), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace", isComposing: true }, ready), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace", defaultPrevented: true }, ready), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace" }, { ...ready, canDelete: false }), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace" }, { ...ready, isDragging: true }), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace" }, { ...ready, hasModal: true }), false);
  assert.equal(shouldTriggerBackspaceDelete({ key: "Backspace" }, { ...ready, isEditableTarget: true }), false);
});

test("delete confirmation modal confirms on Backspace or Enter, cancels on Escape, and ignores repeats", () => {
  const keys = ["Backspace", "Enter"] as const;
  assert.equal(confirmDialogKeyAction({ key: "Backspace" }, keys), "confirm");
  assert.equal(confirmDialogKeyAction({ key: "Backspace" }, keys, "confirm"), "confirm");
  assert.equal(confirmDialogKeyAction({ key: "Backspace" }, keys, "cancel"), "confirm");
  assert.equal(confirmDialogKeyAction({ key: "Enter" }, keys), "confirm");
  assert.equal(confirmDialogKeyAction({ key: "Enter" }, keys, "confirm"), "confirm");
  assert.equal(confirmDialogKeyAction({ key: "Enter" }, keys, "cancel"), "cancel");
  assert.equal(confirmDialogKeyAction({ key: " " }, keys, "confirm"), null);
  assert.equal(confirmDialogKeyAction({ key: " " }, keys, "cancel"), null);
  assert.equal(confirmDialogKeyAction({ key: "Escape" }, keys), "cancel");
  assert.equal(confirmDialogKeyAction({ key: "Escape" }), "cancel");
  assert.equal(confirmDialogKeyAction({ key: "Backspace", repeat: true }, keys), null);
  assert.equal(confirmDialogKeyAction({ key: "Enter", repeat: true }, keys), null);
  assert.equal(confirmDialogKeyAction({ key: "Enter", shiftKey: true }, keys), null);
  assert.equal(confirmDialogKeyAction({ key: "Backspace", metaKey: true }, keys), null);
  assert.equal(confirmDialogKeyAction({ key: "Enter", isComposing: true }, keys), null);
  assert.equal(confirmDialogKeyAction({ key: "a" }, keys), null);
  assert.equal(confirmDialogKeyAction({ key: "Backspace" }), null);
  assert.equal(confirmDialogKeyAction({ key: "Enter" }, undefined, "cancel"), null);
  assert.equal(confirmDialogKeyAction({ key: "Enter" }, undefined, "confirm"), null);
});

test("confirm dialog arrow keys switch focus between Cancel and Confirm in all dialogs", () => {
  for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
    assert.equal(confirmDialogKeyAction({ key }, undefined, "confirm"), "focus-cancel");
    assert.equal(confirmDialogKeyAction({ key }, undefined, "cancel"), "focus-confirm");
    assert.equal(confirmDialogKeyAction({ key }, ["Backspace", "Enter"], "confirm"), "focus-cancel");
    assert.equal(confirmDialogKeyAction({ key }, ["Backspace", "Enter"], "cancel"), "focus-confirm");
  }
  assert.equal(confirmDialogKeyAction({ key: "ArrowLeft" }, undefined, null), "focus-cancel");
  assert.equal(confirmDialogKeyAction({ key: "ArrowUp" }, undefined, null), "focus-cancel");
  assert.equal(confirmDialogKeyAction({ key: "ArrowRight" }, undefined, null), "focus-confirm");
  assert.equal(confirmDialogKeyAction({ key: "ArrowDown" }, undefined, null), "focus-confirm");

  assert.equal(confirmDialogKeyAction({ key: "ArrowLeft", repeat: true }, undefined, "confirm"), null);
  assert.equal(confirmDialogKeyAction({ key: "ArrowLeft", altKey: true }, undefined, "confirm"), null);
  assert.equal(confirmDialogKeyAction({ key: "ArrowRight", metaKey: true }, undefined, "cancel"), null);
  assert.equal(confirmDialogKeyAction({ key: "ArrowLeft", ctrlKey: true }, undefined, "confirm"), null);
  assert.equal(confirmDialogKeyAction({ key: "ArrowRight", shiftKey: true }, undefined, "cancel"), null);
  assert.equal(confirmDialogKeyAction({ key: "ArrowLeft", isComposing: true }, undefined, "confirm"), null);
  assert.equal(confirmDialogKeyAction({ key: "ArrowLeft", defaultPrevented: true }, undefined, "confirm"), null);
});

test("quickDeleteTarget returns the selected entity only when deletable and not inline-editing a title", () => {
  const entities = new Map([
    ["node-1", { id: "node-1", name: "Attention" }],
    ["group-1", { id: "group-1", name: "Transformers" }],
  ]);

  assert.deepEqual(
    quickDeleteTarget("node-1", entities, { canDelete: true, isInlineTitleEditing: false }),
    { id: "node-1", name: "Attention" },
  );
  assert.deepEqual(
    quickDeleteTarget("group-1", entities, { canDelete: true, isInlineTitleEditing: false }),
    { id: "group-1", name: "Transformers" },
  );

  // Hidden when not deletable (e.g. read-only, packed, path mode, editor open, dragging)
  assert.equal(
    quickDeleteTarget("node-1", entities, { canDelete: false, isInlineTitleEditing: false }),
    null,
  );
  // Hidden while inline-editing a new node title
  assert.equal(
    quickDeleteTarget("node-1", entities, { canDelete: true, isInlineTitleEditing: true }),
    null,
  );
  // Hidden when nothing or an unknown id is selected
  assert.equal(
    quickDeleteTarget("", entities, { canDelete: true, isInlineTitleEditing: false }),
    null,
  );
  assert.equal(
    quickDeleteTarget("missing", entities, { canDelete: true, isInlineTitleEditing: false }),
    null,
  );
});
