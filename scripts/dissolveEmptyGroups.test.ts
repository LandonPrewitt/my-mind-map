import assert from "node:assert/strict";
import test from "node:test";
import { buildGraphModel } from "../src/engine/graphModel";
import {
  deleteConceptFromBundle,
  dissolveEmptyGroups,
  dissolveGroup,
  updateConceptInBundle,
} from "../src/engine/mutations";
import { pin, settleEdit } from "../src/engine/spatial";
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
  if (saved.layout) saved.layout = LayoutFileSchema.parse(saved.layout);
  assert.deepEqual(validateDataset(saved).errors, []);
  return buildGraphModel(saved);
}

function makeFixture(): DatasetBundle {
  return {
    subject: SubjectSchema.parse({
      schemaVersion: 1,
      slug: "empty-group-test",
      title: "Empty Group Test",
      scope: "Unit tests for auto-converting empty groups into individual nodes",
      learningGoals: ["Verify empty groups become individual nodes across mutations and load"],
      defaultConceptId: "solo-child",
      groups: [
        {
          id: "solo-group",
          name: "Solo Group",
          meaning: "thing",
          color: "#54c8ed",
          definition: "Top-level group with one child.",
          aliases: ["SG"],
          notes: [{ text: "Solo note" }],
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "outer",
          name: "Outer Group",
          color: "#de9cff",
          subgroups: [
            {
              id: "nested-solo",
              name: "Nested Solo",
              meaning: "concept",
              definition: "Nested group with one child.",
              aliases: ["NS"],
              notes: [{ text: "Nested note" }],
              parentTags: ["topic"],
            },
          ],
        },
        {
          id: "multi-group",
          name: "Multi Group",
          color: "#6ad196",
        },
      ],
    }),
    concepts: ConceptsFileSchema.parse({
      concepts: [
        {
          id: "solo-child",
          name: "Solo Child",
          groupId: "solo-group",
          definition: "Only child in solo group.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "nested-child",
          name: "Nested Child",
          groupId: "outer",
          subgroupId: "nested-solo",
          definition: "Only child in nested solo group.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "multi-a",
          name: "Multi A",
          groupId: "multi-group",
          definition: "First child in multi group.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
        {
          id: "multi-b",
          name: "Multi B",
          groupId: "multi-group",
          definition: "Second child in multi group.",
          sources: [{ status: "unresolved", note: "Pending" }],
          parentTags: ["topic"],
        },
      ],
    }),
    taxonomy: { categories: [{ id: "topic", parents: [] }] },
    relationships: {
      relationships: [
        {
          from: "solo-group",
          to: "multi-group",
          label: "relates to",
          explanation: "Solo group connects to multi group.",
          direction: "both",
        },
        {
          from: "nested-solo",
          to: "multi-a",
          label: "informs",
          explanation: "Nested solo informs Multi A.",
          direction: "one",
        },
      ],
    },
    learningPath: {
      title: "Test Path",
      chapters: [
        {
          id: "ch1",
          title: "Chapter 1",
          goal: "Cover concepts",
          conceptIds: ["solo-child", "nested-child", "multi-a", "multi-b"],
        },
      ],
    },
    layout: LayoutFileSchema.parse({
      mode: "manual",
      positions: {
        "solo-child": { x: 0, y: 0 },
        "nested-child": { x: 400, y: 0 },
        "multi-a": { x: 900, y: 0 },
        "multi-b": { x: 900, y: 120 },
      },
    }),
  };
}

test("deleting the last child of a top-level group converts the group into a standalone node", () => {
  const start = makeFixture();
  const before = reload(start);
  const soloCenter = before.boundsById.get("solo-group")!.center;

  const next = settleEdit(
    deleteConceptFromBundle(pin(start, before), "solo-child"),
    before,
    "solo-child",
  );
  const after = reload(next);

  assert.equal(after.entityById.has("solo-child"), false);
  const solo = after.conceptById.get("solo-group")!;
  assert.ok(solo, "solo-group should convert to an individual concept");
  assert.equal(solo.groupId, "");
  assert.equal(solo.name, "Solo Group");
  assert.equal(solo.meaning, "thing");
  assert.equal(solo.definition, "Top-level group with one child.");
  assert.deepEqual(solo.aliases, ["SG"]);
  assert.deepEqual(solo.notes, [{ text: "Solo note" }]);
  assert.deepEqual(solo.parentTags, ["topic"]);
  assert.deepEqual(after.points.get("solo-group"), soloCenter);
  assert.equal(after.relationships.some((r) => r.from === "solo-group" && r.to === "multi-group"), true);
});

test("deleting the last child of a nested group converts it into a child node of its parent group", () => {
  const start = makeFixture();
  const before = reload(start);

  const next = settleEdit(
    deleteConceptFromBundle(pin(start, before), "nested-child"),
    before,
    "nested-child",
  );
  const after = reload(next);

  assert.equal(after.entityById.has("nested-child"), false);
  assert.equal(after.entityById.get("outer")?.kind, "group");
  const nested = after.conceptById.get("nested-solo")!;
  assert.ok(nested, "nested-solo should convert to a child concept inside outer");
  assert.equal(nested.groupId, "outer");
  assert.equal(nested.subgroupId, undefined);
  assert.deepEqual(nested.groupPathIds, ["outer"]);
  assert.equal(nested.definition, "Nested group with one child.");
  assert.deepEqual(nested.aliases, ["NS"]);
  assert.deepEqual(nested.notes, [{ text: "Nested note" }]);
  assert.equal(after.relationships.some((r) => r.from === "nested-solo" && r.to === "multi-a"), true);
});

test("deleting a group's only empty subgroup converts the parent group into an individual node", () => {
  const start = makeFixture();
  // Remove nested-child's concept directly to simulate an outer->empty-sub hierarchy before deleting empty-sub
  const custom = structuredClone(start);
  custom.concepts.concepts = custom.concepts.concepts.filter((c) => c.id !== "nested-child");
  custom.learningPath!.chapters[0].conceptIds = custom.learningPath!.chapters[0].conceptIds.filter(
    (id) => id !== "nested-child",
  );
  delete custom.layout!.positions!["nested-child"];

  const next = dissolveGroup(custom, "nested-solo", false);
  const after = reload(next);

  assert.equal(after.entityById.has("nested-solo"), false);
  assert.equal(after.entityById.get("outer")?.kind, "concept");
  assert.equal(after.conceptById.get("outer")?.groupId, "");
});

test("editing a concept's parent group to move the last child out converts the vacated group into an individual node", () => {
  const start = makeFixture();
  const before = reload(start);

  // Move solo-child out to ungrouped
  const ungrouped = updateConceptInBundle(pin(start, before), "solo-child", {
    name: "Solo Child",
    aliases: [],
    groupId: "",
    definition: "Only child in solo group.",
    sources: [{ status: "unresolved", note: "Pending" }],
    parentTags: ["topic"],
  });
  const afterUngrouped = reload(ungrouped);
  assert.equal(afterUngrouped.conceptById.get("solo-child")?.groupId, "");
  assert.equal(afterUngrouped.entityById.get("solo-group")?.kind, "concept");
  assert.equal(afterUngrouped.conceptById.get("solo-group")?.groupId, "");

  // Move nested-child out of nested-solo into multi-group -> nested-solo becomes child of outer
  const reparented = updateConceptInBundle(ungrouped, "nested-child", {
    name: "Nested Child",
    aliases: [],
    groupId: "multi-group",
    definition: "Only child in nested solo group.",
    sources: [{ status: "unresolved", note: "Pending" }],
    parentTags: ["topic"],
  });
  const afterReparented = reload(reparented);
  assert.equal(afterReparented.conceptById.get("nested-child")?.groupId, "multi-group");
  assert.equal(afterReparented.entityById.get("outer")?.kind, "group");
  assert.equal(afterReparented.entityById.get("nested-solo")?.kind, "concept");
  assert.deepEqual(afterReparented.conceptById.get("nested-solo")?.groupPathIds, ["outer"]);

  // Multi-group still has multiple children -> moving one out keeps multi-group as a group
  const stillMulti = updateConceptInBundle(reparented, "multi-a", {
    name: "Multi A",
    aliases: [],
    groupId: "",
    definition: "First child in multi group.",
    sources: [{ status: "unresolved", note: "Pending" }],
    parentTags: ["topic"],
  });
  const afterStillMulti = reload(stillMulti);
  assert.equal(afterStillMulti.entityById.get("multi-group")?.kind, "group");
});

test("dissolveEmptyGroups normalizes pre-existing top-level and nested empty groups on load", () => {
  const bundle = makeFixture();
  bundle.subject.groups.push({
    id: "capability-metrics",
    name: "Capability Metrics",
    meaning: "concept",
    color: "#f59e0b",
    definition: "Measures of model capability.",
    aliases: ["Cap Metrics"],
    notes: [{ text: "Keep this note" }],
    parentTags: ["topic"],
  });
  bundle.subject.groups.find((g) => g.id === "multi-group")!.subgroups = [
    {
      id: "empty-nested",
      name: "Empty Nested",
      meaning: "thing",
      definition: "An empty subgroup inside multi-group.",
    },
  ];
  bundle.relationships.relationships.push({
    from: "capability-metrics",
    to: "multi-group",
    label: "evaluates",
    explanation: "Capability metrics evaluate items in multi group.",
    direction: "one",
  });
  bundle.layout!.positions!["capability-metrics"] = { x: 1200, y: -200 };
  bundle.layout!.positions!["empty-nested"] = { x: 950, y: 240 };

  const normalized = dissolveEmptyGroups(bundle);
  assert.notEqual(normalized, bundle);

  const model = reload(normalized);
  const cap = model.conceptById.get("capability-metrics")!;
  assert.ok(cap, "capability-metrics should become a standalone concept");
  assert.equal(cap.groupId, "");
  assert.equal(cap.name, "Capability Metrics");
  assert.equal(cap.definition, "Measures of model capability.");
  assert.deepEqual(cap.aliases, ["Cap Metrics"]);
  assert.deepEqual(cap.notes, [{ text: "Keep this note" }]);
  assert.deepEqual(cap.parentTags, ["topic"]);
  assert.deepEqual(model.points.get("capability-metrics"), { x: 1200, y: -200 });
  assert.equal(
    model.relationships.some((r) => r.from === "capability-metrics" && r.to === "multi-group"),
    true,
  );

  const nested = model.conceptById.get("empty-nested")!;
  assert.ok(nested, "empty-nested should become a child concept of multi-group");
  assert.equal(nested.groupId, "multi-group");
  assert.equal(nested.subgroupId, undefined);
  assert.equal(nested.meaning, "thing");
  assert.equal(nested.definition, "An empty subgroup inside multi-group.");

  // Populated groups remain groups
  assert.equal(model.entityById.get("solo-group")?.kind, "group");
  assert.equal(model.entityById.get("outer")?.kind, "group");
  assert.equal(model.entityById.get("nested-solo")?.kind, "group");
  assert.equal(model.entityById.get("multi-group")?.kind, "group");

  // Running dissolveEmptyGroups again is a strict no-op (same reference)
  assert.equal(dissolveEmptyGroups(normalized), normalized);
});
