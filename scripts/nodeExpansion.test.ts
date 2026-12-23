import assert from "node:assert/strict";
import test from "node:test";
import {
  expandButtonPosition,
  hasInlineDescription,
  pruneExpandedNodes,
  shouldTriggerExpandDescription,
  toggleExpandedNode,
} from "../src/engine/nodeExpansion";

test("hasInlineDescription is true only when a non-whitespace definition exists", () => {
  assert.equal(hasInlineDescription(undefined), false);
  assert.equal(hasInlineDescription({}), false);
  assert.equal(hasInlineDescription({ definition: "" }), false);
  assert.equal(hasInlineDescription({ definition: "   \n\t  " }), false);
  assert.equal(hasInlineDescription({ definition: null }), false);
  assert.equal(hasInlineDescription({ definition: "Low-Rank Adaptation" }), true);
  assert.equal(hasInlineDescription({ definition: "**Bold** _markdown_" }), true);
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

test("expandButtonPosition places the badge in the top-right quadrant for every node shape", () => {
  for (const shape of ["rounded", "square", "pill", "clipped"] as const) {
    const pos = expandButtonPosition(shape);
    assert.ok(pos.x >= 95 && pos.x <= 109, `expected top-right x for ${shape}, got ${pos.x}`);
    assert.ok(pos.y <= -20 && pos.y >= -32, `expected top-right y for ${shape}, got ${pos.y}`);
  }
});
