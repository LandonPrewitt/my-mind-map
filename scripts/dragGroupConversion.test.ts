import assert from "node:assert/strict";
import test from "node:test";
import { buildGraphModel } from "../src/engine/graphModel";
import { noMoves, recordMove, restoreMove } from "../src/engine/moves";
import { dropTarget, members, moveEntity, willDissolveGroup } from "../src/engine/spatial";
import {
  ConceptsFileSchema,
  LayoutFileSchema,
  SubjectSchema,
  validateDataset,
  type DatasetBundle,
} from "../src/schema";

function reload(bundle: DatasetBundle) {
  const saved = JSON.parse(JSON.stringify(bundle));
  saved.subject = SubjectSchema.parse(saved.subject);
  saved.concepts = ConceptsFileSchema.parse(saved.concepts);
  saved.layout = LayoutFileSchema.parse(saved.layout);
  assert.deepEqual(validateDataset(saved).errors, []);
  return buildGraphModel(saved);
}

function makeFixture(): DatasetBundle {
  return {
    subject: SubjectSchema.parse({
      schemaVersion: 1,
      slug: "drag-group-test",
      title: "Drag Group Test",
      scope: "Unit tests for drag-and-drop group creation and dissolution",
      learningGoals: ["Verify node-to-group and group-to-node drag conversions"],
      defaultConceptId: "llm",
      groups: [
        {
          id: "existing-group",
          name: "Existing Group",
          color: "#54c8ed",
          definition: "An existing group with two children.",
          notes: [{ text: "Keep group note" }],
        },
        {
          id: "solo-group",
          name: "Solo Group",
          meaning: "thing",
          color: "#de9cff",
          definition: "A group with one child.",
          aliases: ["Solo"],
          notes: [{ text: "Keep solo note" }],
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
      ],
    }),
    concepts: ConceptsFileSchema.parse({
      concepts: [
        {
          id: "fine-tuning",
          name: "Fine-Tuning Techniques",
          meaning: "concept",
          groupId: "",
          definition: "Methods for adapting pretrained models.",
          aliases: ["FT"],
          notes: [{ text: "FT note" }],
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "llm",
          name: "LLM",
          meaning: "thing",
          groupId: "",
          definition: "Large language model.",
          aliases: ["Large Language Model"],
          notes: [{ text: "LLM note" }],
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "child-a",
          name: "Child A",
          groupId: "existing-group",
          definition: "First child in existing group.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "child-b",
          name: "Child B",
          groupId: "existing-group",
          definition: "Second child in existing group.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "only-child",
          name: "Only Child",
          groupId: "solo-group",
          definition: "Only child in solo group.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
      ],
    }),
    taxonomy: { categories: [{ id: "topic", parents: [] }] },
    relationships: {
      relationships: [
        {
          from: "fine-tuning",
          to: "llm",
          label: "adapts",
          explanation: "Fine-tuning adjusts weights of a pretrained language model.",
          direction: "one",
        },
        {
          from: "solo-group",
          to: "existing-group",
          label: "relates to",
          explanation: "Solo group connects to existing group.",
          direction: "both",
        },
      ],
    },
    learningPath: {
      title: "Test",
      chapters: [
        {
          id: "ch1",
          title: "Chapter 1",
          goal: "Cover all concepts",
          conceptIds: ["fine-tuning", "llm", "child-a", "child-b", "only-child"],
        },
      ],
    },
    layout: LayoutFileSchema.parse({
      mode: "manual",
      positions: {
        "fine-tuning": { x: 0, y: 0 },
        llm: { x: 0, y: 260 },
        "child-a": { x: 800, y: 0 },
        "child-b": { x: 800, y: 110 },
        "only-child": { x: 1400, y: 0 },
      },
    }),
  };
}

test("dropTarget hits standalone nodes, excludes self, and prefers existing containers over inner concepts", () => {
  const model = reload(makeFixture());
  const llmPos = model.points.get("llm")!;
  const ftPos = model.points.get("fine-tuning")!;
  const childAPos = model.points.get("child-a")!;

  // Dragging fine-tuning over standalone llm -> targets llm
  assert.equal(dropTarget(model, members(model, "fine-tuning"), llmPos), "llm");
  // Dragging fine-tuning over itself -> open space
  assert.equal(dropTarget(model, members(model, "fine-tuning"), ftPos), "");
  // Dragging fine-tuning over child-a inside existing-group -> targets existing-group
  assert.equal(dropTarget(model, members(model, "fine-tuning"), childAPos), "existing-group");
  // Dragging over empty canvas -> open space
  assert.equal(dropTarget(model, members(model, "fine-tuning"), { x: -900, y: -900 }), "");
});

test("dropping a standalone node onto another converts target into a group and preserves metadata (both directions)", () => {
  const bundle = makeFixture();
  const model = reload(bundle);
  const llmPos = model.points.get("llm")!;

  // Direction 1: drag fine-tuning onto llm -> llm becomes group containing fine-tuning
  const grouped = moveEntity(bundle, model, "fine-tuning", "llm", { x: 0, y: 260 });
  const after = reload(grouped);

  const llmEntity = after.entityById.get("llm")!;
  assert.equal(llmEntity.kind, "group");
  assert.equal(llmEntity.name, "LLM");
  assert.equal(llmEntity.meaning, "thing");
  assert.equal(llmEntity.definition, "Large language model.");
  assert.deepEqual(llmEntity.aliases, ["Large Language Model"]);
  assert.deepEqual(llmEntity.notes, [{ text: "LLM note" }]);
  assert.deepEqual(llmEntity.parentTags, ["topic"]);
  assert.equal(after.conceptById.get("fine-tuning")?.groupId, "llm");
  assert.deepEqual(after.conceptById.get("fine-tuning")?.groupPathIds, ["llm"]);
  assert.deepEqual(after.boundsById.get("llm")?.center, llmPos);
  // Relationship between fine-tuning and llm stays valid and intact
  assert.equal(after.relationships.length, 2);

  // Direction 2 (vice versa): drag llm onto fine-tuning -> fine-tuning becomes group containing llm
  const ftPos = model.points.get("fine-tuning")!;
  const reversed = moveEntity(bundle, model, "llm", "fine-tuning", { x: 0, y: -260 });
  const afterReversed = reload(reversed);
  assert.equal(afterReversed.entityById.get("fine-tuning")?.kind, "group");
  assert.equal(afterReversed.entityById.get("fine-tuning")?.name, "Fine-Tuning Techniques");
  assert.equal(afterReversed.conceptById.get("llm")?.groupId, "fine-tuning");
  assert.deepEqual(afterReversed.boundsById.get("fine-tuning")?.center, ftPos);
});

test("dragging the last child out of a group dissolves the group back into a standalone node", () => {
  const bundle = makeFixture();
  const model = reload(bundle);
  const soloCenter = model.boundsById.get("solo-group")!.center;

  // Staying inside solo-group does NOT dissolve it
  assert.equal(willDissolveGroup(model, "only-child", "solo-group"), "");
  // Dragging outside solo-group WILL dissolve it
  assert.equal(willDissolveGroup(model, "only-child", ""), "solo-group");

  const moved = moveEntity(bundle, model, "only-child", "", { x: 350, y: 0 });
  const after = reload(moved);

  assert.equal(after.conceptById.get("only-child")?.groupId, "");
  const solo = after.conceptById.get("solo-group")!;
  assert.ok(solo, "solo-group should now be a standalone concept");
  assert.equal(solo.name, "Solo Group");
  assert.equal(solo.meaning, "thing");
  assert.equal(solo.definition, "A group with one child.");
  assert.deepEqual(solo.aliases, ["Solo"]);
  assert.deepEqual(solo.notes, [{ text: "Keep solo note" }]);
  assert.deepEqual(solo.parentTags, ["topic"]);
  assert.deepEqual(after.points.get("solo-group"), soloCenter);
  assert.equal(after.relationships.length, 2);
});

test("dragging the last child out of a group onto another standalone node dissolves source and creates target group", () => {
  const bundle = makeFixture();
  const model = reload(bundle);
  const soloCenter = model.boundsById.get("solo-group")!.center;
  const llmCenter = model.points.get("llm")!;

  assert.equal(willDissolveGroup(model, "only-child", "llm"), "solo-group");

  const moved = moveEntity(bundle, model, "only-child", "llm", { x: -1400, y: 260 });
  const after = reload(moved);

  assert.equal(after.entityById.get("solo-group")?.kind, "concept");
  assert.deepEqual(after.points.get("solo-group"), soloCenter);
  assert.equal(after.entityById.get("llm")?.kind, "group");
  assert.deepEqual(after.boundsById.get("llm")?.center, llmCenter);
  assert.equal(after.conceptById.get("only-child")?.groupId, "llm");
});

test("dragging the last child out of a group into another existing group dissolves source and joins target", () => {
  const bundle = makeFixture();
  const model = reload(bundle);

  assert.equal(willDissolveGroup(model, "only-child", "existing-group"), "solo-group");

  const moved = moveEntity(bundle, model, "only-child", "existing-group", { x: -600, y: 0 });
  const after = reload(moved);

  assert.equal(after.entityById.get("solo-group")?.kind, "concept");
  assert.equal(after.conceptById.get("only-child")?.groupId, "existing-group");
  assert.equal(after.groupById.get("existing-group")?.concepts.length, 3);
});

test("multi-child group only dissolves once its final remaining child is dragged out", () => {
  const bundle = makeFixture();
  const model = reload(bundle);

  // 2 children -> dragging child-a out keeps existing-group as a group
  assert.equal(willDissolveGroup(model, "child-a", ""), "");
  const step1 = moveEntity(bundle, model, "child-a", "", { x: 0, y: -350 });
  const after1 = reload(step1);
  assert.equal(after1.entityById.get("existing-group")?.kind, "group");
  assert.equal(after1.conceptById.get("child-a")?.groupId, "");
  assert.equal(after1.conceptById.get("child-b")?.groupId, "existing-group");

  // 1 child left -> dragging child-b out dissolves existing-group into a concept
  assert.equal(willDissolveGroup(after1, "child-b", ""), "existing-group");
  const step2 = moveEntity(step1, after1, "child-b", "", { x: 0, y: 350 });
  const after2 = reload(step2);
  assert.equal(after2.entityById.get("existing-group")?.kind, "concept");
  assert.equal(after2.conceptById.get("child-b")?.groupId, "");
});

test("undo and redo cleanly reverse node-to-group and group-to-node drag conversions while preserving edits", () => {
  const start = makeFixture();
  const m0 = reload(start);

  // Move 1: drag only-child out of solo-group onto llm (simultaneous dissolve + group creation)
  const step1 = moveEntity(start, m0, "only-child", "llm", { x: -1400, y: 260 });
  const m1 = reload(step1);

  // Edit notes on both converted entities after the move
  step1.subject.groups.find(g => g.id === "llm")!.notes = [{ text: "Edited as group" }];
  step1.concepts.concepts.find(c => c.id === "solo-group")!.notes = [{ text: "Edited as concept" }];

  const history = recordMove(noMoves, start);
  const undone = restoreMove(history, "undo", step1)!;
  const mUndone = reload(undone.bundle);

  assert.equal(mUndone.entityById.get("llm")?.kind, "concept");
  assert.equal(mUndone.entityById.get("solo-group")?.kind, "group");
  assert.equal(mUndone.conceptById.get("only-child")?.groupId, "solo-group");
  assert.deepEqual(mUndone.boundsById, m0.boundsById);
  // Edits made after the move survive undo
  assert.deepEqual(mUndone.entityById.get("llm")?.notes, [{ text: "Edited as group" }]);
  assert.deepEqual(mUndone.entityById.get("solo-group")?.notes, [{ text: "Edited as concept" }]);
  // Top-level group color survives undo
  assert.equal(undone.bundle.subject.groups.find(g => g.id === "solo-group")?.color, "#de9cff");

  const redone = restoreMove(undone.moves, "redo", undone.bundle)!;
  const mRedone = reload(redone.bundle);
  assert.equal(mRedone.entityById.get("llm")?.kind, "group");
  assert.equal(mRedone.entityById.get("solo-group")?.kind, "concept");
  assert.equal(mRedone.conceptById.get("only-child")?.groupId, "llm");
  assert.deepEqual(mRedone.boundsById, m1.boundsById);
});
