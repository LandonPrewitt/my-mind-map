import { previewNode } from "../src/engine/nodePreview";
import { readFileSync } from "node:fs";
import { noMoves, recordMove, restoreMove } from "../src/engine/moves";
import assert from "node:assert/strict";
import test from "node:test";
import { buildGraphModel, buildGraphModelWithLayout, filterConnections } from "../src/engine/graphModel";
import { addConceptToBundle, addGroupToBundle, addNodeToBundle, conceptToGroup, deleteConceptFromBundle, dissolveGroup, updateConceptInBundle, updateGroupInBundle } from "../src/engine/mutations";
import { dropTarget, groupTree, members, moveEntity, pin, placeNewNode, settleEdit } from "../src/engine/spatial";
import { ConceptsFileSchema, LayoutFileSchema, SubjectSchema, validateDataset, type DatasetBundle } from "../src/schema";

const fixture: DatasetBundle = {
  subject: SubjectSchema.parse({
    schemaVersion: 1, slug: "map", title: "Map", scope: "Test", learningGoals: ["Try"],
    defaultConceptId: "leaf",
    groups: [
      { id: "outer", name: "Outer", color: "#468abc", subgroups: [
        { id: "middle", name: "Middle", subgroups: [{ id: "inner", name: "Inner" }] },
      ] },
      { id: "empty", name: "Empty" },
    ],
  }),
  concepts: ConceptsFileSchema.parse({ concepts: [{
    id: "leaf", name: "Leaf", groupId: "outer", subgroupId: "inner",
    definition: "This is the leaf concept.", parentTags: ["tag"],
    sources: [{ status: "unresolved", note: "Pending" }], notes: [{ text: "Keep" }],
  }] }),
  taxonomy: { categories: [{ id: "tag", parents: [] }] },
  relationships: { relationships: [{ from: "leaf", to: "outer", label: "belongs to",
    explanation: "An example of a relationship.", direction: "one" }] },
  learningPath: { title: "Test", chapters: [{ title: "One", goal: "Test", id: "one", conceptIds: ["leaf"] }] },
  layout: { mode: "manual", groups: { outer: { anchorConceptId: "leaf" } },
    positions: { leaf: { x: 12, y: 20 }, empty: { x: 700, y: 20 } } },
};

function reload(bundle: DatasetBundle) {
  const saved = JSON.parse(JSON.stringify(bundle));
  saved.subject = SubjectSchema.parse(saved.subject);
  saved.concepts = ConceptsFileSchema.parse(saved.concepts);
  saved.layout = LayoutFileSchema.parse(saved.layout);
  assert.deepEqual(validateDataset(saved).errors, []);
  return buildGraphModel(saved);
}

test("move a subtree across roots, reject cycles, and detach to canvas", () => {
  const model = reload(fixture);
  assert.equal(dropTarget(model, members(model, "empty"), { x: 12, y: -30 }), "inner");
  assert.equal(dropTarget(model, members(model, "empty"), { x: 12, y: 20 }), "leaf");
  const delta = { x: 690, y: 0 };
  assert.equal(moveEntity(fixture, model, "outer", "inner", delta), fixture);
  const moved = moveEntity(fixture, model, "middle", "empty", delta);
  const after = reload(moved);
  assert.deepEqual(after.concepts[0].groupPathIds, ["empty", "middle", "inner"]);
  assert.deepEqual(after.points.get("leaf"), { x: 702, y: 20 });
  assert.equal(moved.layout?.groups?.outer?.anchorConceptId, undefined);
  assert.equal(after.entityById.get("outer")?.kind, "concept");
  const detached = moveEntity(moved, after, "middle", "", delta);
  assert.deepEqual(reload(detached).concepts[0].groupPathIds, ["middle", "inner"]);
  assert.deepEqual(fixture.layout?.positions?.leaf, { x: 12, y: 20 });
});

test("move individual concepts, auto-dissolve vacated group, retain existing empty containers, and resize ancestors", () => {
  const model = reload(fixture);
  const moved = moveEntity(fixture, model, "leaf", "", { x: 800, y: 400 });
  const after = reload(moved);
  assert.deepEqual(after.concepts[0].groupPathIds, []);
  assert.equal(after.entityById.get("inner")?.kind, "concept");
  assert.equal(after.containers.length, 3);
  const nested = moveEntity(moved, after, "leaf", "middle", { x: 0, y: 0 });
  assert.ok(reload(nested).groups[0].height > after.groups[0].height);
  assert.equal(reload(moveEntity(nested, reload(nested), "leaf", "empty", { x: 0, y: 0 })).groups[0].height, after.groups[0].height);
});

test("conversion preserves content, links and learning order, deletion lifts children", () => {
  const group = conceptToGroup(fixture, "leaf");
  assert.equal(reload(group).learningPath, null);
  const back = dissolveGroup(group, "leaf", true);
  assert.deepEqual(reload(back).concepts[0].notes, [{ text: "Keep" }]);
  assert.equal(reload(back).learningPath?.steps[0].conceptId, "leaf");
  assert.deepEqual(back.relationships, fixture.relationships);
  const lifted = dissolveGroup(back, "outer", false);
  assert.deepEqual(reload(lifted).concepts[0].groupPathIds, ["middle", "inner"]);
  assert.equal(lifted.relationships.relationships.length, 0);
  const afterDelete = reload(deleteConceptFromBundle(lifted, "leaf"));
  assert.deepEqual(afterDelete.concepts.map((c) => [c.id, c.groupPathIds]), [["inner", ["middle"]]]);
});

test("automatic layout retains empty groups and can be pinned", async () => {
  const empty: DatasetBundle = {
    ...structuredClone(fixture),
    subject: { ...structuredClone(fixture.subject), defaultConceptId: undefined },
    concepts: { concepts: [] },
    relationships: { relationships: [] },
    learningPath: undefined,
    layout: undefined,
  };
  const model = await buildGraphModelWithLayout(empty);
  assert.equal(model.containers.length, 4);
  const next = pin(empty, model);
  const created = addGroupToBundle(next, "Inner");
  assert.notEqual(created.groupId, "inner");
  const { bundle } = addConceptToBundle(created.bundle, {
    name: "Middle", groupId: "inner", aliases: [], definition: "This is a test definition.",
    sources: [{ status: "unresolved", note: "Test" }], parentTags: [],
  });
  assert.deepEqual(reload(bundle).concepts[0].groupPathIds, ["outer", "middle", "inner"]);
});

test("deleting an entity retains shared categories and avoids fallback cycles", () => {
  const shared = structuredClone(fixture);
  shared.taxonomy.categories.push({ id: "outer", parents: [] });
  shared.concepts.concepts[0].parentTags = ["outer"];
  assert.deepEqual(reload(dissolveGroup(shared, "outer", false)).concepts[0].parentTags, ["outer"]);

  const cycle = structuredClone(fixture);
  cycle.subject.groups[0].parentTags = ["leaf"];
  const added = addConceptToBundle(cycle, {
    name: "Other", aliases: [], parentTags: ["tag"], groupId: "outer",
    definition: "Another example definition.", sources: fixture.concepts.concepts[0].sources,
  });
  added.bundle.concepts.concepts[0].parentTags = ["other"];
  reload(added.bundle);
  reload(deleteConceptFromBundle(added.bundle, "other"));
});

function addLeaf(bundle: DatasetBundle, name: string, groupId: string, x: number, y: number) {
  const added = addConceptToBundle(bundle, {
    name, groupId, aliases: [], definition: "A concept used for arranging the map.",
    sources: fixture.concepts.concepts[0].sources, parentTags: ["tag"],
  });
  added.bundle.layout = { ...bundle.layout!, positions: {
    ...bundle.layout?.positions, [added.conceptId]: { x, y },
  } };
  return added.bundle;
}

function assertSeparate(model: ReturnType<typeof reload>, ...ids: string[]) {
  for (const id of ids) {
    for (const other of ids) {
      if (id === other) continue;
      const a = model.boundsById.get(id)!;
      const b = model.boundsById.get(other)!;
      assert.ok(Math.abs(a.center.x - b.center.x) > a.halfW + b.halfW ||
        Math.abs(a.center.y - b.center.y) > a.halfH + b.halfH, id + " overlaps " + other);
    }
  }
}

test("dropping onto a concept arranges a deep group and preserves manual moves", () => {
  const pair = addLeaf(fixture, "Second", "inner", 25, 112);
  const before = addLeaf(pair, "Incoming", "", 900, 20);
  const moved = moveEntity(before, reload(before), "incoming", "inner", { x: -888, y: 0 });
  const model = reload(moved);
  assertSeparate(model, "leaf", "second", "incoming");
  const [a, b, c] = model.concepts.map(node => model.points.get(node.id)!);
  assert.equal(a.x, b.x);
  assert.equal(b.x, c.x);
  assert.equal(b.y - a.y, 90);
  assert.equal(c.y - b.y, 90);
  assert.deepEqual(model.points.get("incoming"), moved.layout!.positions!.incoming);
  assert.deepEqual(model.boundsById.get("empty"), reload(before).boundsById.get("empty"));
  const manual = reload(moveEntity(moved, model, "leaf", "inner", { x: 4, y: 3 }));
  assert.deepEqual(manual.points.get("leaf"), { x: a.x + 4, y: a.y + 3 });
  assert.deepEqual(manual.points.get("second"), b);
  assert.deepEqual(manual.points.get("incoming"), c);
});

test("subgroups move as single items and nearby siblings stay fixed", () => {
  let before = addLeaf(fixture, "Partner", "inner", 12, 115);
  before = addLeaf(before, "Neighbor", "outer", 340, 20);
  before = addLeaf(before, "Direct", "middle", 12, 250);
  before = addLeaf(before, "Incoming", "", 900, 20);
  const model = reload(before);
  const moved = reload(moveEntity(before, model, "incoming", "middle", { x: -888, y: 230 }));
  assertSeparate(moved, "inner", "direct", "incoming");
  assertSeparate(moved, "middle", "neighbor");
  assert.deepEqual(moved.points.get("neighbor"), model.points.get("neighbor"));
  assert.equal(moved.points.get("partner")!.y - moved.points.get("leaf")!.y, 95);
  assert.equal(moved.points.get("partner")!.x, moved.points.get("leaf")!.x);
});

test("moving a group into a populated group keeps the subtree clear of concepts", () => {
  const before = addLeaf(fixture, "Resident", "empty", 700, 20);
  const moved = reload(moveEntity(before, reload(before), "middle", "empty", { x: 688, y: 0 }));
  assertSeparate(moved, "middle", "resident");
  assert.deepEqual(moved.conceptById.get("leaf")!.groupPathIds, ["empty", "middle", "inner"]);
});

test("a widening ancestor stays clear of nodes beside a stationary sibling", () => {
  let before = structuredClone(fixture);
  before.subject.groups[0].subgroups = [{ id: "inner", name: "Inner" }];
  before.layout!.positions!.leaf = { x: 0, y: 0 };
  before = addLeaf(before, "Sibling", "outer", -400, 0);
  before = addLeaf(before, "Outside", "", -400, 130);
  before = addLeaf(before, "Incoming", "", 500, 0);
  const model = reload(before);
  const after = reload(moveEntity(before, model, "incoming", "inner", { x: -500, y: 0 }));
  assertSeparate(after, "outer", "outside");
  assertSeparate(after, "sibling", "inner");
  assert.deepEqual(after.points.get("outside"), model.points.get("outside"));
  assert.deepEqual(after.points.get("sibling"), model.points.get("sibling"));
});

test("the node form creates an empty nested group and then a concept inside it", () => {
  const draft = {
    name: "Details", groupId: "inner", aliases: [], parentTags: [], sources: [], definition: "",
  };
  const model = reload(fixture);
  const group = addNodeToBundle(pin(fixture, model), draft, "group");
  const placed = placeNewNode(group.bundle, model, group.id, draft.groupId, { x: 12, y: 20 });
  const after = reload(placed);
  assert.equal(after.containers.find(b => b.id === group.id)?.depth, 3);
  assertSeparate(after, group.id, "leaf");
  assert.equal(after.concepts.length, 1);
  const child = addNodeToBundle(placed, {
    ...draft, name: "Example", groupId: group.id, definition: "An example inside the new group.",
    sources: fixture.concepts.concepts[0].sources,
  }, "concept");
  const saved = reload(placeNewNode(child.bundle, after, child.id, group.id, after.boundsById.get(group.id)!.center));
  assert.deepEqual(saved.conceptById.get(child.id)?.groupPathIds, ["outer", "middle", "inner", group.id]);
  assert.equal(fixture.subject.groups[0].subgroups![0].subgroups![0].subgroups, undefined);
});

test("creating a group retains shared fields and supports a new parent", () => {
  const draft = {
    name: "Archive", groupId: "", newGroupName: "Projects", aliases: ["Past"], parentTags: ["history"],
    definition: "Projects completed in previous years.", sources: fixture.concepts.concepts[0].sources,
    studyQuestion: { prompt: "Which years?", answer: "Previous years." },
  };
  const added = addNodeToBundle(fixture, draft, "group");
  const model = reload(added.bundle);
  const group = model.subject.groups.at(-1)!.subgroups![0];
  assert.equal(group.id, added.id);
  for (const key of ["definition", "aliases", "parentTags", "sources", "studyQuestion"] as const)
    assert.deepEqual(group[key], draft[key]);
});

test("undo and redo restore subtree order, anchors and rearranged neighbors across multiple moves", () => {
  const start = addLeaf(fixture, "Resident", "empty", 700, 20);
  const first = moveEntity(start, reload(start), "middle", "empty", { x: 688, y: 0 });
  const last = moveEntity(first, reload(first), "leaf", "", { x: 300, y: 200 });
  const history = recordMove(recordMove(noMoves, start), first);
  const one = restoreMove(history, "undo", last)!;
  const two = restoreMove(one.moves, "undo", one.bundle)!;
  assert.equal(restoreMove(two.moves, "undo", two.bundle), undefined);
  const three = restoreMove(two.moves, "redo", two.bundle)!;
  const four = restoreMove(three.moves, "redo", three.bundle)!;
  for (const [actual, expected] of [[one.bundle, first], [two.bundle, start], [three.bundle, first], [four.bundle, last]]) {
    const actualModel = reload(actual);
    const expectedModel = reload(expected);
    assert.deepEqual(actualModel.boundsById, expectedModel.boundsById);
    assert.deepEqual(actual.layout, expected.layout);
    assert.deepEqual(
      [...groupTree(actual.subject.groups).entries()].map(([id, e]) => [id, e.parent]),
      [...groupTree(expected.subject.groups).entries()].map(([id, e]) => [id, e.parent]),
    );
    assert.deepEqual(
      actual.concepts.concepts.map(c => [c.id, c.groupId, c.subgroupId]).sort(),
      expected.concepts.concepts.map(c => [c.id, c.groupId, c.subgroupId]).sort(),
    );
  }
  assert.equal(recordMove(one.moves, one.bundle).redo.length, 0);
  assert.equal(history.undo.length, 2);
  assert.equal(history.redo.length, 0);
});

test("undo restores automatic layout without overwriting edited content", async () => {
  const start = { ...fixture, layout: undefined };
  const model = await buildGraphModelWithLayout(start);
  const moved = moveEntity(start, model, "leaf", "", { x: 250, y: 20 });
  moved.subject.groups[0].name = "Renamed";
  moved.concepts.concepts[0].notes = [{ text: "Added later" }];
  const undo = restoreMove(recordMove(noMoves, start), "undo", moved)!;
  assert.equal(undo.bundle.layout, undefined);
  assert.deepEqual((await buildGraphModelWithLayout(undo.bundle)).boundsById, model.boundsById);
  assert.equal(undo.bundle.subject.groups[0].name, "Renamed");
  assert.deepEqual(undo.bundle.concepts.concepts[0].notes, [{ text: "Added later" }]);
  const redo = restoreMove(undo.moves, "redo", undo.bundle)!;
  assert.deepEqual(reload(redo.bundle).boundsById, reload(moved).boundsById);
});

function assertGroupSpacing(model: ReturnType<typeof buildGraphModel>) {
  const tree = groupTree(model.subject.groups);
  const ancestors = (id: string) => {
    const ids = new Set<string>();
    for (let p = tree.get(id)?.parent; p; p = tree.get(p)?.parent) ids.add(p);
    return ids;
  };
  for (const [id, a] of model.boundsById) {
    const parents = model.conceptById.get(id)?.groupPathIds ?? [...ancestors(id)];
    for (const box of model.containers) {
      if (id === box.id || ancestors(box.id).has(id)) continue;
      const dx = Math.abs(a.center.x - box.center.x);
      const dy = Math.abs(a.center.y - box.center.y);
      if (parents.includes(box.id)) {
        assert.ok(dx + a.halfW <= box.width / 2 && dy + a.halfH <= box.height / 2,
          id + " outside " + box.id);
      } else {
        assert.ok(dx >= a.halfW + box.width / 2 + 21.99 || dy >= a.halfH + box.height / 2 + 21.99,
          id + " too close to " + box.id);
      }
    }
  }
}

test("ML demo separates every unrelated pair in radial, pinned and automatic layouts", async () => {
  const read = (name: string) => JSON.parse(readFileSync(new URL(`../demo/ml-llm/${name}.json`, import.meta.url), "utf8"));
  const demo: DatasetBundle = {
    subject: read("subject"), concepts: read("concepts"), taxonomy: read("taxonomy"),
    relationships: read("relationships"), learningPath: read("learning-path"), layout: read("layout"),
  };
  assert.equal(demo.layout?.mode, "radial-groups");
  const model = await buildGraphModelWithLayout(demo);
  // Baseline from the same 86 cards in the former centered rows.
  // Activation clipping was added after the area measurement, in an existing group.
  const baseline = await buildGraphModelWithLayout({
    ...demo,
    concepts: { ...demo.concepts, concepts: demo.concepts.concepts.filter(c => c.id !== "activation-clipping") },
  });
  const originalGroups = baseline.groups.filter(g => !["model-research", "research-practice"].includes(g.id));
  const originalCount = originalGroups.reduce((sum, g) => sum + g.concepts.length, 0);
  assert.equal(originalCount, 86);
  const occupied = originalCount * 222 * 68;
  const area = originalGroups.reduce((sum, g) => sum + g.width * g.height, 0);
  assert.ok(area - occupied < (5301120 - occupied) * 0.7);
  const evaluation = model.groupById.get("evaluation-group")!;
  assert.ok(evaluation.width * evaluation.height < 1062 * 628 * 0.8);
  assertSeparate(model, ...model.points.keys());
  assertSeparate(model, "data-essentials", "learning-from-structure", "prediction-tasks");
  assertGroupSpacing(model);
  const pinned = reload(pin(demo, model));
  assertGroupSpacing(pinned);
  assert.deepEqual(pinned.boundsById, model.boundsById);
  const moved = moveEntity(demo, model, "temperature", "model-architecture", {
    x: 1075.9916167738809, y: -321.1207074202228,
  });
  const reloaded = reload(moved);
  assertGroupSpacing(reloaded);
  for (const [id, { center }] of reloaded.boundsById) {
    const saved = moved.layout!.positions![id];
    assert.ok(Math.hypot(center.x - saved.x, center.y - saved.y) < 1e-7, id);
  }
  const automatic = await buildGraphModelWithLayout({ ...demo, layout: undefined });
  assertGroupSpacing(automatic);
  assertGroupSpacing(reload(pin(demo, automatic)));
});

test("saved collisions at several depths resolve without rewriting the file or changing internal offsets", () => {
  const saved = addLeaf(fixture, "Partner", "inner", 17, 125);
  saved.subject.groups[0].subgroups![0].subgroups!.push({ id: "peer", name: "Peer" });
  saved.subject.groups[1].subgroups = [{ id: "other", name: "Other" }];
  Object.assign(saved.layout!.positions!, { peer: { x: 12, y: 20 }, other: { x: 12, y: 20 } });
  const original = structuredClone(saved);
  const model = buildGraphModel(saved);
  assertGroupSpacing(model);
  assert.deepEqual(saved, original);
  assert.deepEqual(model.points.get("leaf"), { x: 12, y: 20 });
  assert.deepEqual(model.points.get("partner"), { x: 17, y: 125 });
  assert.deepEqual(reload(pin(saved, model)).boundsById, model.boundsById);
});

test("manual group collisions, ancestor growth, reparenting and history keep neighboring branches clear", () => {
  const start = addLeaf(fixture, "Partner", "inner", 12, 125);
  const before = reload(start);
  const moved = moveEntity(start, before, "outer", "", { x: 688, y: 0 });
  const after = reload(moved);
  assertGroupSpacing(after);
  assert.deepEqual(after.boundsById.get("empty"), before.boundsById.get("empty"));
  assert.equal(after.points.get("partner")!.y - after.points.get("leaf")!.y, 105);
  const undo = restoreMove(recordMove(noMoves, start), "undo", moved)!;
  assert.deepEqual(reload(undo.bundle).boundsById, before.boundsById);
  const redo = restoreMove(undo.moves, "redo", undo.bundle)!;
  assert.deepEqual(reload(redo.bundle).boundsById, after.boundsById);
  const wider = moveEntity(start, before, "partner", "inner", { x: 800, y: 0 });
  assertGroupSpacing(reload(wider));
  assertGroupSpacing(reload(moveEntity(wider, reload(wider), "inner", "empty", { x: 0, y: 0 })));
});

function footprint(model: ReturnType<typeof reload>, id: string) {
  const b = model.boundsById.get(id)!;
  return 4 * b.halfW * b.halfH;
}

function checkSaved(bundle: DatasetBundle) {
  const model = reload(bundle);
  assertGroupSpacing(model);
  assertSeparate(model, ...model.points.keys());
  for (const [id, box] of model.boundsById)
    assert.deepEqual(box.center, bundle.layout!.positions![id], id);
  return model;
}

test("creation, conversion and deletion close gaps through mixed ancestors", () => {
  let start = addLeaf(fixture, "Distant", "inner", 12, 600);
  start = addLeaf(start, "Direct", "middle", -900, 50);
  start = addLeaf(start, "Top", "outer", -900, -800);
  const before = reload(start);
  const added = addGroupToBundle(pin(start, before), "New branch", "inner");
  const saved = placeNewNode(added.bundle, before, added.groupId, "inner", { x: 0, y: 900 });
  const after = checkSaved(saved);
  for (const id of ["inner", "middle", "outer"])
    assert.ok(footprint(after, id) < footprint(before, id) * 0.7, id);
  assert.deepEqual(after.boundsById.get("empty"), before.boundsById.get("empty"));
  const deleted = settleEdit(dissolveGroup(saved, added.groupId, false), after, added.groupId);
  const smaller = checkSaved(deleted);
  assert.ok(footprint(smaller, "inner") < footprint(after, "inner"));
  const converted = settleEdit(conceptToGroup(deleted, "distant"), smaller, "distant");
  const group = checkSaved(converted);
  const restored = settleEdit(dissolveGroup(converted, "distant", true), group, "distant");
  assert.equal(footprint(checkSaved(restored), "inner"), footprint(smaller, "inner"));
  const removed = settleEdit(deleteConceptFromBundle(restored, "distant"), reload(restored), "distant");
  assert.ok(footprint(checkSaved(removed), "inner") < footprint(smaller, "inner"));
});

test("drag and form moves compact both paths, preserve unrelated roots and replay exactly", () => {
  let start = addLeaf(fixture, "Middle leaf", "inner", 12, 350);
  start = addLeaf(start, "Last", "inner", 12, 680);
  start = addLeaf(start, "Resident", "empty", 700, 20);
  start = addLeaf(start, "Other", "empty", 700, 640);
  start = addLeaf(start, "Neighbor", "", 1600, 20);
  const before = reload(start);
  const edited = updateConceptInBundle(pin(start, before), "middle-leaf", {
    name: "Moved", aliases: [], definition: "Moved through the editor.", groupId: "empty",
    parentTags: ["tag"], sources: fixture.concepts.concepts[0].sources,
  });
  for (const moved of [
    settleEdit(edited, before, "middle-leaf"),
    moveEntity(start, before, "middle-leaf", "empty", { x: 688, y: 0 }),
  ]) {
    const after = checkSaved(moved);
    for (const id of ["inner", "middle", "outer", "empty"])
      assert.ok(footprint(after, id) < footprint(before, id) / 2, id);
    assert.deepEqual(after.points.get("neighbor"), before.points.get("neighbor"));
    const undo = restoreMove(recordMove(noMoves, start), "undo", moved)!;
    assert.deepEqual(reload(undo.bundle).boundsById, before.boundsById);
    const redo = restoreMove(undo.moves, "redo", undo.bundle)!;
    assert.deepEqual(checkSaved(redo.bundle).boundsById, after.boundsById);
  }
});

test("saving a concept as a group retains draft edits and the chosen parent", () => {
  const edited = updateConceptInBundle(fixture, "leaf", {
    name: "Edited", groupId: "middle", aliases: ["Alias"], definition: "",
    sources: [], parentTags: ["tag"],
  });
  const group = conceptToGroup(edited, "leaf");
  const node = reload(group).entityById.get("leaf")!;
  assert.equal(node.kind, "group");
  assert.equal(node.name, "Edited");
  assert.deepEqual(node.aliases, ["Alias"]);
  assert.equal(groupTree(group.subject.groups).get("leaf")!.parent, "middle");
  const restored = reload(dissolveGroup(group, "leaf", true)).conceptById.get("leaf")!;
  assert.equal(restored.subgroupId, "middle");
  assert.equal(restored.name, "Edited");
  assert.deepEqual(restored.notes, [{ text: "Keep" }]);
});

test("saving a populated group as a concept retains edits and lifts its children", () => {
  const edited = updateGroupInBundle(fixture, "middle", {
    name: "Updated middle", aliases: [], sources: [], parentTags: ["tag"],
  });
  const converted = dissolveGroup(edited, "middle", true);
  const model = reload(converted);
  assert.equal(model.conceptById.get("middle")!.name, "Updated middle");
  assert.equal(groupTree(converted.subject.groups).get("inner")!.parent, "outer");
  assert.equal(model.conceptById.get("leaf")!.subgroupId, "inner");
});

test("legacy nodes default to concept and all four choices survive reload", () => {
  for (const entity of reload(fixture).entityById.values()) assert.equal(entity.meaning, "concept");
  for (const meaning of ["concept", "thing"] as const) {
    for (const kind of ["concept", "group"] as const) {
      const { bundle, id } = addNodeToBundle(fixture, {
        ...fixture.concepts.concepts[0], name: "Example", groupId: "inner", meaning,
      }, kind);
      const entity = reload(bundle).entityById.get(id)!;
      assert.equal(entity.kind, kind);
      assert.equal(entity.meaning, meaning);
    }
  }
});

test("mixed meanings survive moving a subtree and converting both ways", () => {
  const leaf = fixture.concepts.concepts[0];
  const edited = updateConceptInBundle(fixture, "leaf", { ...leaf, groupId: "inner", meaning: "thing" });
  const mixed = updateGroupInBundle(edited, "middle", {
    name: "Middle", meaning: "thing", aliases: [], sources: [], parentTags: [],
  });
  const moved = moveEntity(mixed, reload(mixed), "middle", "empty", { x: 500, y: 0 });
  const grouped = conceptToGroup(moved, "leaf");
  assert.equal(reload(grouped).entityById.get("leaf")!.meaning, "thing");
  const restored = reload(dissolveGroup(dissolveGroup(grouped, "middle", true), "leaf", true));
  assert.equal(restored.conceptById.get("middle")!.meaning, "thing");
  assert.equal(restored.conceptById.get("leaf")!.meaning, "thing");
  assert.equal(restored.conceptById.get("leaf")!.subgroupId, "inner");
  assert.equal(restored.entityById.get("inner")!.meaning, "concept");
});

test("live edits update map labels, focus entities and filtered connections without changing saved data", () => {
  const original = structuredClone(fixture);
  const model = buildGraphModel(fixture);
  const point = () => ({ x: 700, y: 20 });
  for (const id of ["leaf", "outer", "inner"]) {
    const kind = model.entityById.get(id)!.kind;
    const live = previewNode(fixture, model, { id, kind, name: "Typing", meaning: "thing" }, point);
    assert.equal(live.entityById.get(id)?.meaning, "thing");
    assert.equal(live.entityById.get(id)?.name, "Typing");
    assert.equal((kind === "group" ? live.containers : live.concepts).find(n => n.id === id)?.name, "Typing");
    assert.equal(live.points, model.points);
    if (id !== "inner") assert.equal(filterConnections(live, "concept").related("leaf").length, 0);
  }
  assert.equal(previewNode(fixture, model, undefined, point), model);
  assert.equal(filterConnections(model, "concept").related("leaf").length, 1);
  assert.deepEqual(fixture, original);
});

test("previewing moves and conversions leaves nested children in place on cancel", () => {
  const model = buildGraphModel(fixture);
  const point = () => ({ x: 700, y: 20 });
  const draft = { name: "Draft", meaning: "thing" } as const;
  const moved = previewNode(fixture, model, { ...draft, id: "leaf", kind: "concept", groupId: "empty" }, point);
  assert.equal(moved.conceptById.get("leaf")?.groupId, "empty");
  const converted = previewNode(fixture, model, { ...draft, id: "leaf", kind: "group" }, point);
  assert.ok(converted.containers.some(b => b.id === "leaf"));
  const lifted = previewNode(fixture, model, { ...draft, id: "inner", kind: "concept" }, point);
  assert.equal(lifted.conceptById.get("leaf")?.subgroupId, "middle");
  assert.equal(lifted.conceptById.get("inner")?.meaning, "thing");
  assert.equal(model.conceptById.get("leaf")?.subgroupId, "inner");
  assert.equal(fixture.concepts.concepts[0].subgroupId, "inner");
});
