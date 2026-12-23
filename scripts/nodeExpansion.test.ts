import assert from "node:assert/strict";
import test from "node:test";
import {
  canStartInlineEdit,
  expandButtonPosition,
  expandDescriptionAction,
  DESCRIPTION_WIDTH,
  fitDescriptionWidth,
  hasInlineDescription,
  panToReveal,
  promoteExpandedNode,
  pruneExpandedNodes,
  shouldSaveInlineDescription,
  shouldTriggerExpandDescription,
  toggleExpandedNode,
} from "../src/engine/nodeExpansion";
import { selectedEntityId } from "../src/engine/selection";
import { updateEntityDefinitionInBundle } from "../src/engine/mutations";
import type { DatasetBundle } from "../src/schema";

test("hasInlineDescription is true only when a non-whitespace definition exists", () => {
  assert.equal(hasInlineDescription(undefined), false);
  assert.equal(hasInlineDescription({}), false);
  assert.equal(hasInlineDescription({ definition: "" }), false);
  assert.equal(hasInlineDescription({ definition: "   \n\t  " }), false);
  assert.equal(hasInlineDescription({ definition: null }), false);
  assert.equal(hasInlineDescription({ definition: "Low-Rank Adaptation" }), true);
  assert.equal(hasInlineDescription({ definition: "**Bold** _markdown_" }), true);
});

test("description boxes widen with their text and stop at the widest size", () => {
  const textArea = (area: number) => (width: number) => area / width;
  assert.equal(fitDescriptionWidth(textArea(9_000)), DESCRIPTION_WIDTH.min);
  const medium = fitDescriptionWidth(textArea(150_000));
  assert.ok(medium > DESCRIPTION_WIDTH.min && medium < DESCRIPTION_WIDTH.max);
  assert.equal(fitDescriptionWidth(textArea(5_000_000)), DESCRIPTION_WIDTH.max);
});

test("the map pans just enough to bring the text cursor back into view", () => {
  const view = { left: 0, right: 800, top: 0, bottom: 600 };
  const caret = (x: number, top: number) => ({ left: x, right: x, top, bottom: top + 20 });
  assert.deepEqual(panToReveal(caret(400, 300), view), { x: 0, y: 0 });
  assert.deepEqual(panToReveal(caret(400, 600), view), { x: 0, y: -20 });
  assert.deepEqual(panToReveal(caret(-30, -10), view), { x: 30, y: 10 });
});

test("E writes a first description on an editable map and toggles an existing one", () => {
  assert.equal(expandDescriptionAction({ definition: "Text" }, true), "toggle");
  assert.equal(expandDescriptionAction({ definition: "Text" }, false), "toggle");
  assert.equal(expandDescriptionAction({ definition: " " }, true), "write");
  assert.equal(expandDescriptionAction({}, true), "write");
  assert.equal(expandDescriptionAction({}, false), null);
  assert.equal(expandDescriptionAction(undefined, true), null);
});

test("E acts on a selected group exactly as it does on a selected node", () => {
  const entities = new Map([
    ["node", { definition: "Text" }], ["group", { definition: "Text" }], ["empty-group", {}],
  ]);
  // A node is selected by id, and a group through its "@" tag.
  const nodeId = selectedEntityId("node", "", "");
  const groupId = selectedEntityId("", "@group", "group");
  assert.equal(expandDescriptionAction(entities.get(nodeId), true), "toggle");
  assert.equal(expandDescriptionAction(entities.get(groupId), true), "toggle");
  assert.equal(expandDescriptionAction(entities.get(selectedEntityId("", "@empty-group", "empty-group")), true), "write");
  // A "#tag" filter selects no single node or group.
  assert.equal(expandDescriptionAction(entities.get(selectedEntityId("node", "topic", "")), true), null);
});

test("a card for a first description stays open while it is being written", () => {
  const entities = new Map([["new", {}], ["other", {}]]);
  assert.deepEqual(pruneExpandedNodes(["new", "other", "gone"], entities, new Set(["new", "gone"])), ["new"]);
});

test("Escape and Ctrl/Cmd+Enter save an inline description instead of discarding it", () => {
  assert.equal(shouldSaveInlineDescription({ key: "Escape" }), true);
  assert.equal(shouldSaveInlineDescription({ key: "Enter", ctrlKey: true }), true);
  assert.equal(shouldSaveInlineDescription({ key: "Enter", metaKey: true }), true);

  // Plain Enter adds a line, and keys already handled or used by an input method are left alone
  assert.equal(shouldSaveInlineDescription({ key: "Enter" }), false);
  assert.equal(shouldSaveInlineDescription({ key: "Escape", defaultPrevented: true }), false);
  assert.equal(shouldSaveInlineDescription({ key: "Escape", isComposing: true }), false);
});

test("toggleExpandedNode expands, collapses, and orders most recently expanded last", () => {
  const first = toggleExpandedNode([], "lora");
  assert.deepEqual(first, ["lora"]);

  const both = toggleExpandedNode(first, "attention");
  assert.deepEqual(both, ["lora", "attention"]);

  // Collapsing the first keeps the remaining one in place
  const onlySecond = toggleExpandedNode(both, "lora");
  assert.deepEqual(onlySecond, ["attention"]);

  // Re-expanding puts it at the end (top layer)
  const reordered = toggleExpandedNode(onlySecond, "lora");
  assert.deepEqual(reordered, ["attention", "lora"]);

  // Ignoring empty ids
  assert.deepEqual(toggleExpandedNode(reordered, ""), ["attention", "lora"]);
});

test("pruneExpandedNodes drops missing or empty-definition nodes and keeps reference when unchanged", () => {
  const entities = new Map<string, { definition?: string | null }>([
    ["lora", { definition: "Adapts frozen weights with low-rank matrices." }],
    ["empty", { definition: "   " }],
    ["attention", { definition: "Weights token relevance." }],
  ]);

  const stable = ["lora", "attention"];
  assert.equal(pruneExpandedNodes(stable, entities), stable);

  const pruned = pruneExpandedNodes(["lora", "empty", "deleted", "attention"], entities);
  assert.deepEqual(pruned, ["lora", "attention"]);
});

test("E shortcut triggers inline expansion only for an unobstructed selection", () => {
  const ready = {
    canExpand: true,
    isDragging: false,
    hasModal: false,
    isEditableTarget: false,
  };

  assert.equal(shouldTriggerExpandDescription({ key: "e" }, ready), true);
  assert.equal(shouldTriggerExpandDescription({ key: "E" }, ready), true);

  assert.equal(shouldTriggerExpandDescription({ key: "e", repeat: true }, ready), false);
  assert.equal(shouldTriggerExpandDescription({ key: "e", defaultPrevented: true }, ready), false);
  assert.equal(shouldTriggerExpandDescription({ key: "e", isComposing: true }, ready), false);
  assert.equal(shouldTriggerExpandDescription({ key: "e", ctrlKey: true }, ready), false);
  assert.equal(shouldTriggerExpandDescription({ key: "e", metaKey: true }, ready), false);
  assert.equal(shouldTriggerExpandDescription({ key: "e", altKey: true }, ready), false);
  assert.equal(shouldTriggerExpandDescription({ key: "e", shiftKey: true }, ready), false);
  assert.equal(shouldTriggerExpandDescription({ key: "x" }, ready), false);
  assert.equal(shouldTriggerExpandDescription({ key: " " }, ready), false);

  assert.equal(shouldTriggerExpandDescription({ key: "e" }, { ...ready, canExpand: false }), false);
  assert.equal(shouldTriggerExpandDescription({ key: "e" }, { ...ready, isDragging: true }), false);
  assert.equal(shouldTriggerExpandDescription({ key: "e" }, { ...ready, hasModal: true }), false);
  assert.equal(shouldTriggerExpandDescription({ key: "e" }, { ...ready, isEditableTarget: true }), false);
});

test("expandButtonPosition places the badge strictly inside the top-right corner for every node shape", () => {
  const buttonRadius = 8.5;
  for (const shape of ["rounded", "square", "pill", "clipped"] as const) {
    const pos = expandButtonPosition(shape);
    assert.ok(
      pos.x + buttonRadius <= 106.5 && pos.x >= 80,
      `expected inside top-right x for ${shape}, got ${pos.x}`,
    );
    assert.ok(
      pos.y - buttonRadius >= -29.5 && pos.y <= -10,
      `expected inside top-right y for ${shape}, got ${pos.y}`,
    );
  }
});

test("promoteExpandedNode moves an expanded id to the top layer without duplicating", () => {
  assert.deepEqual(promoteExpandedNode(["lora", "attention", "rag"], "lora"), [
    "attention",
    "rag",
    "lora",
  ]);
  assert.deepEqual(promoteExpandedNode(["lora", "attention"], "attention"), [
    "lora",
    "attention",
  ]);
  assert.deepEqual(promoteExpandedNode(["lora"], "missing"), ["lora"]);
});

test("canStartInlineEdit requires editable map, non-editing state, and non-link target", () => {
  assert.equal(
    canStartInlineEdit({ canEdit: true, isEditing: false, isLinkTarget: false }),
    true,
  );
  assert.equal(
    canStartInlineEdit({ canEdit: false, isEditing: false, isLinkTarget: false }),
    false,
  );
  assert.equal(
    canStartInlineEdit({ canEdit: true, isEditing: true, isLinkTarget: false }),
    false,
  );
  assert.equal(
    canStartInlineEdit({ canEdit: true, isEditing: false, isLinkTarget: true }),
    false,
  );
});

test("updateEntityDefinitionInBundle updates concept, group, and subgroup definitions while preserving other fields", () => {
  const bundle: DatasetBundle = {
    subject: {
      slug: "test-map",
      title: "Test Map",
      subtitle: "Testing inline edits",
      groups: [
        {
          id: "adaptation",
          name: "Adaptation",
          color: "#4a9",
          definition: "Original group def",
          aliases: ["Fine-tuning"],
          visuals: ["kv-cache"],
          parentTags: ["ml"],
          subgroups: [
            {
              id: "peft",
              name: "PEFT",
              definition: "Original subgroup def",
              sources: [{ label: "Paper", url: "https://example.com/peft" }],
            },
          ],
        },
      ],
    },
    concepts: {
      concepts: [
        {
          id: "lora",
          name: "LoRA",
          aliases: ["Low-Rank Adaptation"],
          groupId: "adaptation",
          subgroupId: "peft",
          definition: "Original concept def",
          studyQuestion: { prompt: "Why LoRA?", answer: "Fewer trainable weights." },
          qa: [],
          notes: [],
          sources: [{ label: "LoRA paper", url: "https://example.com/lora" }],
          attachments: [{ filename: "diagram.png", label: "Diagram" }],
          visuals: ["kv-cache"],
          parentTags: ["ml"],
        },
      ],
    },
    relationships: { relationships: [] },
    taxonomy: { categories: [{ id: "ml", parents: [] }] },
  };

  // Concept update preserves subgroup membership, visuals, attachments, studyQuestion, and sources
  const updatedConceptBundle = updateEntityDefinitionInBundle(
    bundle,
    "lora",
    "Updated **LoRA** _markdown_.",
  );
  const updatedConcept = updatedConceptBundle.concepts.concepts[0]!;
  assert.equal(updatedConcept.definition, "Updated **LoRA** _markdown_.");
  assert.equal(updatedConcept.groupId, "adaptation");
  assert.equal(updatedConcept.subgroupId, "peft");
  assert.deepEqual(updatedConcept.aliases, ["Low-Rank Adaptation"]);
  assert.deepEqual(updatedConcept.visuals, ["kv-cache"]);
  assert.deepEqual(updatedConcept.attachments, [{ filename: "diagram.png", label: "Diagram" }]);
  assert.deepEqual(updatedConcept.studyQuestion, {
    prompt: "Why LoRA?",
    answer: "Fewer trainable weights.",
  });
  assert.equal(updatedConcept.sources.length, 1);

  // Top-level group update preserves visuals and subgroups
  const updatedGroupBundle = updateEntityDefinitionInBundle(
    updatedConceptBundle,
    "adaptation",
    "Updated **group** def.",
  );
  const updatedGroup = updatedGroupBundle.subject.groups[0]!;
  assert.equal(updatedGroup.definition, "Updated **group** def.");
  assert.deepEqual(updatedGroup.visuals, ["kv-cache"]);
  assert.deepEqual(updatedGroup.aliases, ["Fine-tuning"]);

  // Nested subgroup update preserves sources
  const updatedSubgroupBundle = updateEntityDefinitionInBundle(
    updatedGroupBundle,
    "peft",
    "Updated **subgroup** def.",
  );
  const updatedSubgroup = updatedSubgroupBundle.subject.groups[0]!.subgroups![0]!;
  assert.equal(updatedSubgroup.definition, "Updated **subgroup** def.");
  assert.equal(updatedSubgroup.sources?.length, 1);

  // Unknown entity id returns the bundle unchanged
  assert.equal(
    updateEntityDefinitionInBundle(updatedSubgroupBundle, "nonexistent", "ignored"),
    updatedSubgroupBundle,
  );
});
