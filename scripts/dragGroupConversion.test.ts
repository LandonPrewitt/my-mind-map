import assert from "node:assert/strict";
import test from "node:test";
import { buildGraphModel } from "../src/engine/graphModel";
import { noMoves, recordMove, restoreMove } from "../src/engine/moves";
import { dropTarget, members, moveEntity, willDissolveGroups } from "../src/engine/spatial";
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

test("dropTarget hits top-level and nested nodes before their enclosing containers and excludes self", () => {
  const model = reload(makeFixture());
  const llmPos = model.points.get("llm")!;
  const ftPos = model.points.get("fine-tuning")!;
  const childAPos = model.points.get("child-a")!;
  const existingBox = model.containers.find(b => b.id === "existing-group")!;

  // Dragging fine-tuning over standalone llm -> targets llm
  assert.equal(dropTarget(model, members(model, "fine-tuning"), llmPos), "llm");
  // Dragging fine-tuning over itself -> open space
  assert.equal(dropTarget(model, members(model, "fine-tuning"), ftPos), "");
  // Dragging fine-tuning over child-a inside existing-group -> targets child-a (more specific than existing-group)
  assert.equal(dropTarget(model, members(model, "fine-tuning"), childAPos), "child-a");
  // Dragging fine-tuning over existing-group's header area outside child cards -> targets existing-group
  assert.equal(
    dropTarget(model, members(model, "fine-tuning"), {
      x: existingBox.center.x,
      y: existingBox.center.y - existingBox.height / 2 + 12,
    }),
    "existing-group",
  );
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
  assert.deepEqual(willDissolveGroups(model, ["only-child"], "solo-group"), []);
  // Dragging outside solo-group WILL dissolve it
  assert.deepEqual(willDissolveGroups(model, ["only-child"], ""), ["solo-group"]);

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

  assert.deepEqual(willDissolveGroups(model, ["only-child"], "llm"), ["solo-group"]);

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

  assert.deepEqual(willDissolveGroups(model, ["only-child"], "existing-group"), ["solo-group"]);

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
  assert.deepEqual(willDissolveGroups(model, ["child-a"], ""), []);
  const step1 = moveEntity(bundle, model, "child-a", "", { x: 0, y: -350 });
  const after1 = reload(step1);
  assert.equal(after1.entityById.get("existing-group")?.kind, "group");
  assert.equal(after1.conceptById.get("child-a")?.groupId, "");
  assert.equal(after1.conceptById.get("child-b")?.groupId, "existing-group");

  // 1 child left -> dragging child-b out dissolves existing-group into a concept
  assert.deepEqual(willDissolveGroups(after1, ["child-b"], ""), ["existing-group"]);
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

function makeNestedTrainingFixture(): DatasetBundle {
  return {
    subject: SubjectSchema.parse({
      schemaVersion: 1,
      slug: "nested-drag-group-test",
      title: "Nested Drag Group Test",
      scope: "Unit tests for nested drag-and-drop group creation and dissolution",
      learningGoals: ["Verify nested node-to-group and group-to-node drag conversions"],
      defaultConceptId: "sft",
      groups: [
        {
          id: "training",
          name: "Training",
          color: "#54c8ed",
          definition: "Model training stages.",
          subgroups: [
            {
              id: "fine-tuning-techniques",
              name: "Fine-Tuning Techniques",
              definition: "Parameter-efficient fine-tuning methods.",
            },
          ],
        },
      ],
    }),
    concepts: ConceptsFileSchema.parse({
      concepts: [
        {
          id: "lora",
          name: "LoRA",
          groupId: "training",
          subgroupId: "fine-tuning-techniques",
          definition: "Low-rank adaptation.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "qlora",
          name: "QLoRA",
          groupId: "training",
          subgroupId: "fine-tuning-techniques",
          definition: "Quantized low-rank adaptation.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "pre-training",
          name: "Pre-Training",
          groupId: "training",
          definition: "Initial self-supervised training.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "sft",
          name: "SFT",
          meaning: "concept",
          groupId: "training",
          definition: "Supervised fine-tuning.",
          aliases: ["Supervised Fine-Tuning"],
          notes: [{ text: "Keep SFT note" }],
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "standalone",
          name: "Standalone",
          groupId: "",
          definition: "Top-level concept outside Training.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
      ],
    }),
    taxonomy: { categories: [{ id: "topic", parents: [] }] },
    relationships: {
      relationships: [
        {
          from: "fine-tuning-techniques",
          to: "sft",
          label: "implements",
          explanation: "Fine-tuning techniques are used during SFT.",
          direction: "one",
        },
        {
          from: "pre-training",
          to: "sft",
          label: "precedes",
          explanation: "Pre-training comes before SFT.",
          direction: "one",
        },
      ],
    },
    learningPath: {
      title: "Test",
      chapters: [
        {
          id: "ch1",
          title: "Chapter 1",
          goal: "Cover nested concepts",
          conceptIds: ["lora", "qlora", "pre-training", "sft", "standalone"],
        },
      ],
    },
    layout: LayoutFileSchema.parse({
      mode: "manual",
      positions: {
        lora: { x: 0, y: 0 },
        qlora: { x: 0, y: 100 },
        "pre-training": { x: 340, y: 0 },
        sft: { x: 340, y: 100 },
        standalone: { x: 1000, y: 0 },
      },
    }),
  };
}

test("dragging a nested subgroup onto a sibling node converts the target into a nested group and supports undo/redo", () => {
  const start = makeNestedTrainingFixture();
  const m0 = reload(start);
  const sftPos = m0.points.get("sft")!;
  const ftMoving = members(m0, "fine-tuning-techniques");

  // Hovering over SFT inside Training targets SFT, not Training
  assert.equal(dropTarget(m0, ftMoving, sftPos), "sft");
  // Training still has Pre-Training and SFT, so moving Fine-Tuning Techniques does not dissolve Training
  assert.deepEqual(willDissolveGroups(m0, ["fine-tuning-techniques"], "sft"), []);

  const grouped = moveEntity(start, m0, "fine-tuning-techniques", "sft", { x: 340, y: 50 });
  const m1 = reload(grouped);

  const sftEntity = m1.entityById.get("sft")!;
  assert.equal(sftEntity.kind, "group");
  assert.equal(sftEntity.name, "SFT");
  assert.equal(sftEntity.definition, "Supervised fine-tuning.");
  assert.deepEqual(sftEntity.aliases, ["Supervised Fine-Tuning"]);
  assert.deepEqual(sftEntity.notes, [{ text: "Keep SFT note" }]);
  assert.deepEqual(sftEntity.parentTags, ["topic"]);
  assert.equal(m1.containers.find(b => b.id === "sft")?.depth, 1);
  assert.equal(m1.containers.find(b => b.id === "fine-tuning-techniques")?.depth, 2);
  assert.deepEqual(m1.conceptById.get("lora")?.groupPathIds, ["training", "sft", "fine-tuning-techniques"]);
  assert.deepEqual(m1.conceptById.get("qlora")?.groupPathIds, ["training", "sft", "fine-tuning-techniques"]);
  assert.deepEqual(m1.conceptById.get("pre-training")?.groupPathIds, ["training"]);
  assert.equal(m1.relationships.length, 2);

  // Undo and redo restore cleanly while keeping post-move edits
  grouped.subject.groups[0].subgroups!.find(g => g.id === "sft")!.notes = [{ text: "Edited nested SFT" }];
  const undone = restoreMove(recordMove(noMoves, start), "undo", grouped)!;
  const mUndone = reload(undone.bundle);
  assert.equal(mUndone.entityById.get("sft")?.kind, "concept");
  assert.deepEqual(mUndone.conceptById.get("sft")?.groupPathIds, ["training"]);
  assert.deepEqual(mUndone.conceptById.get("sft")?.notes, [{ text: "Edited nested SFT" }]);
  assert.deepEqual(mUndone.conceptById.get("lora")?.groupPathIds, ["training", "fine-tuning-techniques"]);
  assert.deepEqual(mUndone.boundsById, m0.boundsById);

  const redone = restoreMove(undone.moves, "redo", undone.bundle)!;
  const mRedone = reload(redone.bundle);
  assert.equal(mRedone.entityById.get("sft")?.kind, "group");
  assert.deepEqual(mRedone.conceptById.get("lora")?.groupPathIds, ["training", "sft", "fine-tuning-techniques"]);
  assert.deepEqual(mRedone.boundsById, m1.boundsById);
});

test("dragging a nested node onto another nested node inside the same group converts the target into a nested group", () => {
  const start = makeNestedTrainingFixture();
  const m0 = reload(start);
  const sftPos = m0.points.get("sft")!;

  assert.equal(dropTarget(m0, members(m0, "pre-training"), sftPos), "sft");
  const moved = moveEntity(start, m0, "pre-training", "sft", { x: 0, y: 100 });
  const after = reload(moved);

  assert.equal(after.entityById.get("sft")?.kind, "group");
  assert.equal(after.containers.find(b => b.id === "sft")?.depth, 1);
  assert.deepEqual(after.conceptById.get("pre-training")?.groupPathIds, ["training", "sft"]);
  assert.deepEqual(after.conceptById.get("lora")?.groupPathIds, ["training", "fine-tuning-techniques"]);
});

test("dragging the sole subgroup out of a nested group dissolves it back into a child node inside its parent", () => {
  const start = makeNestedTrainingFixture();
  const m0 = reload(start);
  const nested = moveEntity(start, m0, "fine-tuning-techniques", "sft", { x: 340, y: 50 });
  const mNested = reload(nested);

  // Staying inside SFT does not dissolve SFT
  assert.deepEqual(willDissolveGroups(mNested, ["fine-tuning-techniques"], "sft"), []);
  // Dragging out to Training, to sibling Pre-Training, or to open space dissolves SFT
  assert.deepEqual(willDissolveGroups(mNested, ["fine-tuning-techniques"], "training"), ["sft"]);
  assert.deepEqual(willDissolveGroups(mNested, ["fine-tuning-techniques"], "pre-training"), ["sft"]);
  assert.deepEqual(willDissolveGroups(mNested, ["fine-tuning-techniques"], ""), ["sft"]);

  // 1. Drag back into Training -> SFT dissolves into a child concept inside Training
  const backToTraining = moveEntity(nested, mNested, "fine-tuning-techniques", "training", { x: -300, y: 0 });
  const mBack = reload(backToTraining);
  assert.equal(mBack.entityById.get("sft")?.kind, "concept");
  assert.deepEqual(mBack.conceptById.get("sft")?.groupPathIds, ["training"]);
  assert.deepEqual(mBack.conceptById.get("sft")?.notes, [{ text: "Keep SFT note" }]);
  assert.deepEqual(mBack.conceptById.get("lora")?.groupPathIds, ["training", "fine-tuning-techniques"]);
  assert.equal(mBack.relationships.length, 2);

  // 2. Drag onto sibling node Pre-Training -> SFT dissolves into a child node AND Pre-Training becomes a nested group
  const ontoSibling = moveEntity(nested, mNested, "fine-tuning-techniques", "pre-training", { x: 0, y: -150 });
  const mSibling = reload(ontoSibling);
  assert.equal(mSibling.entityById.get("sft")?.kind, "concept");
  assert.deepEqual(mSibling.conceptById.get("sft")?.groupPathIds, ["training"]);
  assert.equal(mSibling.entityById.get("pre-training")?.kind, "group");
  assert.deepEqual(mSibling.conceptById.get("lora")?.groupPathIds, ["training", "pre-training", "fine-tuning-techniques"]);

  // 3. Drag out to open space -> SFT dissolves into a child node inside Training, Fine-Tuning Techniques becomes top-level
  const toTopLevel = moveEntity(nested, mNested, "fine-tuning-techniques", "", { x: -800, y: 0 });
  const mTop = reload(toTopLevel);
  assert.equal(mTop.entityById.get("sft")?.kind, "concept");
  assert.deepEqual(mTop.conceptById.get("sft")?.groupPathIds, ["training"]);
  assert.equal(mTop.containers.find(b => b.id === "fine-tuning-techniques")?.depth, 0);
  assert.deepEqual(mTop.conceptById.get("lora")?.groupPathIds, ["fine-tuning-techniques"]);
});

test("dragging a top-level group onto a standalone node converts the target into a group containing the dragged group", () => {
  const start = makeNestedTrainingFixture();
  const m0 = reload(start);
  const standalonePos = m0.points.get("standalone")!;

  assert.equal(dropTarget(m0, members(m0, "training"), standalonePos), "standalone");
  const moved = moveEntity(start, m0, "training", "standalone", { x: 800, y: 0 });
  const after = reload(moved);

  assert.equal(after.entityById.get("standalone")?.kind, "group");
  assert.equal(after.containers.find(b => b.id === "standalone")?.depth, 0);
  assert.equal(after.containers.find(b => b.id === "training")?.depth, 1);
  assert.deepEqual(after.conceptById.get("lora")?.groupPathIds, ["standalone", "training", "fine-tuning-techniques"]);
  assert.deepEqual(after.conceptById.get("sft")?.groupPathIds, ["standalone", "training"]);
});

test("cycle guard prevents dragging a group onto any of its own descendant nodes", () => {
  const start = makeNestedTrainingFixture();
  const m0 = reload(start);
  const sftPos = m0.points.get("sft")!;
  const loraPos = m0.points.get("lora")!;

  // Dragging Training over its own descendants SFT or LoRA never targets them
  assert.equal(dropTarget(m0, members(m0, "training"), sftPos), "");
  assert.equal(dropTarget(m0, members(m0, "training"), loraPos), "");
  // Dragging Fine-Tuning Techniques over its own child LoRA targets enclosing Training, not LoRA
  assert.equal(dropTarget(m0, members(m0, "fine-tuning-techniques"), loraPos), "training");
  // Direct moveEntity / willDissolveGroups calls with descendant targets are rejected
  assert.deepEqual(willDissolveGroups(m0, ["fine-tuning-techniques"], "lora"), []);
  assert.equal(moveEntity(start, m0, "training", "sft", { x: 10, y: 10 }), start);
  assert.equal(moveEntity(start, m0, "fine-tuning-techniques", "lora", { x: 10, y: 10 }), start);
});
