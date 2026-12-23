import assert from "node:assert/strict";
import test from "node:test";
import { buildGraphModel } from "../src/engine/graphModel";
import { noMoves, recordMove, restoreMove } from "../src/engine/moves";
import { groupTree, itemsInBox, moveEntity, outermost, willDissolveGroups } from "../src/engine/spatial";
import { ConceptsFileSchema, LayoutFileSchema, SubjectSchema, validateDataset, type DatasetBundle, type Point } from "../src/schema";

const spots: Record<string, [string, string | undefined, number, number]> = {
  a: ["top", "inner", 0, 0], b: ["top", "inner", 0, 100], c: ["top", undefined, 400, 0],
  d: ["", undefined, 1200, 0], e: ["", undefined, 1200, 200], f: ["other", undefined, 2000, 0], g: ["other", undefined, 2000, 100],
};
const bundle: DatasetBundle = {
  subject: SubjectSchema.parse({
    schemaVersion: 1, slug: "multi", title: "Multi", scope: "Test", learningGoals: ["Try"], defaultConceptId: "a",
    groups: [
      { id: "top", name: "Top", color: "#54c8ed", subgroups: [{ id: "inner", name: "Inner" }] },
      { id: "other", name: "Other", color: "#de9cff" },
    ],
  }),
  concepts: ConceptsFileSchema.parse({ concepts: Object.entries(spots).map(([id, [groupId, subgroupId]]) => ({
    id, name: id.toUpperCase(), groupId, subgroupId, definition: "A definition for " + id, parentTags: ["topic"],
    sources: [{ status: "unresolved", note: "Pending" }],
  })) }),
  taxonomy: { categories: [{ id: "topic", parents: [] }] },
  relationships: { relationships: [] },
  learningPath: { title: "T", chapters: [{ id: "one", title: "One", goal: "All", conceptIds: Object.keys(spots) }] },
  layout: LayoutFileSchema.parse({
    mode: "manual", positions: Object.fromEntries(Object.entries(spots).map(([id, [, , x, y]]) => [id, { x, y }])),
  }),
};

function reload(value: DatasetBundle) {
  assert.deepEqual(validateDataset(value).errors, []);
  assert.equal(value.concepts.concepts.length + groupTree(value.subject.groups).size, 10);
  return buildGraphModel(value);
}
const model = reload(bundle);
const around = (...ids: string[]): [Point, Point] => {
  const boxes = ids.map(id => model.boundsById.get(id)!);
  return [
    { x: Math.min(...boxes.map(b => b.center.x - b.halfW)) - 1, y: Math.min(...boxes.map(b => b.center.y - b.halfH)) - 1 },
    { x: Math.max(...boxes.map(b => b.center.x + b.halfW)) + 1, y: Math.max(...boxes.map(b => b.center.y + b.halfH)) + 1 },
  ];
};
function assertMoved(after: typeof model, ids: string[], delta: Point) {
  for (const id of ids) {
    const p = model.boundsById.get(id)!.center, q = after.boundsById.get(id)!.center;
    assert.ok(Math.abs(q.x - p.x - delta.x) < 1e-6 && Math.abs(q.y - p.y - delta.y) < 1e-6, id);
  }
}

test("the box selects what it fully covers, drawn from any corner", () => {
  const [p, q] = around("d", "e");
  assert.deepEqual(itemsInBox(model, p, q).sort(), ["d", "e"]);
  assert.deepEqual(itemsInBox(model, q, p).sort(), ["d", "e"]);
  assert.deepEqual(itemsInBox(model, { x: q.x, y: p.y }, { x: p.x, y: q.y }).sort(), ["d", "e"]);
  assert.deepEqual(itemsInBox(model, p, { x: q.x - 5, y: q.y }), []);
  assert.deepEqual(itemsInBox(model, { x: 5000, y: 0 }, { x: 5000, y: 0 }), []);
});

test("a covered group stands for its contents, and a partly covered group leaves its nodes selectable", () => {
  assert.deepEqual(itemsInBox(model, ...around("top", "d")).sort(), ["d", "top"]);
  assert.deepEqual(itemsInBox(model, ...around("inner")), ["inner"]);
  assert.deepEqual(itemsInBox(model, ...around("a", "b")).sort(), ["a", "b"]);
  assert.deepEqual(outermost(model, ["a", "inner", "top", "c", "d"]), ["top", "d"]);
});

test("nodes, nested groups and top-level groups move by the same distance, once each", () => {
  const delta = { x: 30, y: 900 };
  for (const ids of [["d", "e"], ["top", "d"], ["top", "inner", "a", "d"], ["inner", "c", "e"], ["top", "other", "d"]]) {
    const moved = moveEntity(bundle, model, ids, null, delta);
    const after = reload(moved);
    assertMoved(after, ids, delta);
    for (const c of model.concepts) assert.deepEqual(after.conceptById.get(c.id)!.groupPathIds, c.groupPathIds, c.id);
    const undo = restoreMove(recordMove(noMoves, bundle), "undo", moved)!;
    assert.deepEqual(buildGraphModel(undo.bundle).boundsById, model.boundsById);
  }
});

test("items from different groups keep their own group, unlike a move to open space", () => {
  const delta = { x: 0, y: 700 };
  const kept = reload(moveEntity(bundle, model, ["a", "b", "d"], null, delta));
  assert.equal(kept.conceptById.get("a")!.subgroupId, "inner");
  assertMoved(kept, ["a", "b", "d"], delta);

  assert.deepEqual(willDissolveGroups(model, ["a", "b", "f", "g"], ""), ["inner", "other"]);
  assert.deepEqual(willDissolveGroups(model, ["a", "f"], ""), []);
  const out = reload(moveEntity(bundle, model, ["a", "b", "f", "g"], "", delta));
  for (const id of ["a", "b", "f", "g"]) assert.deepEqual(out.conceptById.get(id)!.groupPathIds, [], id);
  for (const id of ["inner", "other"]) assert.equal(out.entityById.get(id)!.kind, "concept");
  assertMoved(out, ["a", "b", "f", "g"], delta);
});

test("dropping several items onto a node or group puts them all in it without overlaps", () => {
  for (const target of ["e", "other"]) {
    const moved = moveEntity(bundle, model, ["inner", "c", "d"], target, { x: 10, y: 10 });
    const after = reload(moved);
    assert.equal(groupTree(moved.subject.groups).get("inner")!.parent, target);
    assert.deepEqual(after.conceptById.get("a")!.groupPathIds, [target, "inner"]);
    for (const id of ["c", "d"]) assert.deepEqual(after.conceptById.get(id)!.groupPathIds, [target]);
    const boxes = ["inner", "c", "d"].map(id => after.boundsById.get(id)!);
    boxes.forEach((p, i) => boxes.slice(i + 1).forEach(q => assert.ok(
      Math.abs(p.center.x - q.center.x) >= p.halfW + q.halfW - 1e-6 || Math.abs(p.center.y - q.center.y) >= p.halfH + q.halfH - 1e-6)));
    const undo = restoreMove(recordMove(noMoves, bundle), "undo", moved)!;
    assert.deepEqual(buildGraphModel(undo.bundle).boundsById, model.boundsById);
  }
  // A selected group can never be dropped inside itself.
  assert.equal(moveEntity(bundle, model, ["top", "d"], "inner", { x: 0, y: 0 }), bundle);
});
