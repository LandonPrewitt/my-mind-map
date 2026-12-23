import assert from "node:assert/strict";
import test from "node:test";
import {
  inlineTitleKeyAction,
  nextDefaultNodeName,
  resolveNewNodeTitle,
  shouldTriggerInlineRename,
} from "../src/engine/inlineTitle";
import { updateEntityNameInBundle } from "../src/engine/mutations";
import type { DatasetBundle } from "../src/schema";

test("nextDefaultNodeName chooses New node and increments past existing names case-insensitively", () => {
  assert.equal(nextDefaultNodeName([]), "New node");
  assert.equal(nextDefaultNodeName(["Attention", "LoRA"]), "New node");
  assert.equal(nextDefaultNodeName(["new node"]), "New node 2");
  assert.equal(nextDefaultNodeName(["New node", "  NEW NODE 2  "]), "New node 3");
  assert.equal(nextDefaultNodeName(["New node", "New node 3"]), "New node 2");
});

test("resolveNewNodeTitle saves trimmed text or falls back to default name when empty", () => {
  assert.equal(resolveNewNodeTitle("Transformer", "New node"), "Transformer");
  assert.equal(resolveNewNodeTitle("  KV Cache  ", "New node"), "KV Cache");
  assert.equal(resolveNewNodeTitle("", "New node"), "New node");
  assert.equal(resolveNewNodeTitle("   \t\n ", "New node"), "New node");
  assert.equal(resolveNewNodeTitle("", "New node 2"), "New node 2");
  assert.equal(resolveNewNodeTitle("   ", "   "), "New node");
});

test("inlineTitleKeyAction commits on Enter and Escape in create mode, cancels on Escape in rename mode", () => {
  assert.equal(inlineTitleKeyAction({ key: "Enter" }), "commit");
  assert.equal(inlineTitleKeyAction({ key: "Escape" }), "commit");
  assert.equal(inlineTitleKeyAction({ key: "Enter" }, "create"), "commit");
  assert.equal(inlineTitleKeyAction({ key: "Escape" }, "create"), "commit");
  assert.equal(inlineTitleKeyAction({ key: "Enter" }, "rename"), "commit");
  assert.equal(inlineTitleKeyAction({ key: "Escape" }, "rename"), "cancel");
  assert.equal(inlineTitleKeyAction({ key: "Enter", isComposing: true }, "rename"), null);
  assert.equal(inlineTitleKeyAction({ key: "Escape", isComposing: true }, "rename"), null);
  assert.equal(inlineTitleKeyAction({ key: "Escape", defaultPrevented: true }, "rename"), null);
  assert.equal(inlineTitleKeyAction({ key: "Backspace" }, "rename"), null);
  assert.equal(inlineTitleKeyAction({ key: "e" }, "rename"), null);
  assert.equal(inlineTitleKeyAction({ key: "]" }, "rename"), null);
  assert.equal(inlineTitleKeyAction({ key: "/" }, "rename"), null);
});

test("resolveNewNodeTitle keeps the previous title when rename input is cleared", () => {
  assert.equal(resolveNewNodeTitle("  Self-Attention  ", "Attention"), "Self-Attention");
  assert.equal(resolveNewNodeTitle("", "Attention"), "Attention");
  assert.equal(resolveNewNodeTitle("   \t\n ", "Attention"), "Attention");
});

test("shouldTriggerInlineRename gates the F2 shortcut on selection and canvas state", () => {
  const ready = {
    canRename: true,
    isDragging: false,
    hasModal: false,
    isEditableTarget: false,
  };
  assert.equal(shouldTriggerInlineRename({ key: "F2" }, ready), true);
  assert.equal(shouldTriggerInlineRename({ key: "F2" }, { ...ready, canRename: false }), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2" }, { ...ready, isDragging: true }), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2" }, { ...ready, hasModal: true }), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2" }, { ...ready, isEditableTarget: true }), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2", repeat: true }, ready), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2", defaultPrevented: true }, ready), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2", isComposing: true }, ready), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2", ctrlKey: true }, ready), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2", metaKey: true }, ready), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2", altKey: true }, ready), false);
  assert.equal(shouldTriggerInlineRename({ key: "F2", shiftKey: true }, ready), false);
  assert.equal(shouldTriggerInlineRename({ key: "Enter" }, ready), false);
  assert.equal(shouldTriggerInlineRename({ key: "e" }, ready), false);
});

test("updateEntityNameInBundle renames a concept or group while preserving other fields", () => {
  const bundle: DatasetBundle = {
    subject: {
      slug: "test-map",
      title: "Test Map",
      subtitle: "Testing inline naming",
      groups: [
        {
          id: "core",
          name: "Core",
          color: "#4a9",
          definition: "Core group",
          aliases: ["Basics"],
          visuals: ["kv-cache"],
          parentTags: ["ml"],
        },
      ],
    },
    concepts: {
      concepts: [
        {
          id: "new-node",
          name: "New node",
          aliases: ["Draft"],
          groupId: "core",
          definition: "Original definition",
          studyQuestion: { prompt: "Q?", answer: "A." },
          qa: [],
          notes: [],
          sources: [{ label: "Source", url: "https://example.com" }],
          attachments: [{ filename: "note.png", label: "Note" }],
          visuals: ["kv-cache"],
          parentTags: ["ml"],
        },
      ],
    },
    relationships: { relationships: [] },
    taxonomy: { categories: [{ id: "ml", parents: [] }] },
    layout: {
      mode: "manual",
      positions: { "new-node": { x: 120, y: 240 } },
    },
  };

  const renamed = updateEntityNameInBundle(bundle, "new-node", "  Attention Head  ");
  const concept = renamed.concepts.concepts[0]!;
  assert.equal(concept.name, "Attention Head");
  assert.equal(concept.groupId, "core");
  assert.equal(concept.definition, "Original definition");
  assert.deepEqual(concept.aliases, ["Draft"]);
  assert.deepEqual(concept.visuals, ["kv-cache"]);
  assert.deepEqual(concept.attachments, [{ filename: "note.png", label: "Note" }]);
  assert.deepEqual(renamed.layout?.positions?.["new-node"], { x: 120, y: 240 });

  // No-op on blank or unchanged name or unknown id
  assert.equal(updateEntityNameInBundle(renamed, "new-node", "   "), renamed);
  assert.equal(updateEntityNameInBundle(renamed, "new-node", "Attention Head"), renamed);
  assert.equal(updateEntityNameInBundle(renamed, "missing", "Other"), renamed);

  // Group rename preserves group fields
  const renamedGroup = updateEntityNameInBundle(renamed, "core", "Foundations");
  assert.equal(renamedGroup.subject.groups[0]!.name, "Foundations");
  assert.equal(renamedGroup.subject.groups[0]!.definition, "Core group");
  assert.deepEqual(renamedGroup.subject.groups[0]!.visuals, ["kv-cache"]);
});
