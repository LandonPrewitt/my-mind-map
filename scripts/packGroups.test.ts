import assert from "node:assert/strict";
import test from "node:test";
import { buildGraphModel } from "../src/engine/graphModel";
import { noMoves, recordMove, restoreMove } from "../src/engine/moves";
import { applyPackedLayoutToBundle, packOffsets, packRects, shiftModel, type PackRect } from "../src/engine/packGroups";
import { ConceptsFileSchema, SubjectSchema, validateDataset, type DatasetBundle } from "../src/schema";

const rects: PackRect[] = [
  { id: "a", x: 0, y: 0, w: 400, h: 300 },
  { id: "b", x: 3000, y: 0, w: 200, h: 200 },
  { id: "c", x: 0, y: 2500, w: 600, h: 150 },
  { id: "d", x: 2800, y: 2600, w: 250, h: 400 },
  { id: "e", x: 1500, y: 1200, w: 222, h: 68 },
];

function placed(spots: Map<string, { x: number; y: number }>) {
  return rects.map(r => ({ ...r, ...spots.get(r.id)! }));
}

test("packed rectangles keep at least the gap between each other", () => {
  const out = placed(packRects(rects, 48, 1.5));
  for (const a of out) for (const b of out) {
    if (a === b) continue;
    const apart = a.x + a.w + 48 <= b.x + 1e-6 || b.x + b.w + 48 <= a.x + 1e-6 ||
      a.y + a.h + 48 <= b.y + 1e-6 || b.y + b.h + 48 <= a.y + 1e-6;
    assert.ok(apart, `${a.id} and ${b.id} overlap`);
  }
});

test("packing shrinks the block and keeps it centered where it was", () => {
  const out = placed(packRects(rects, 48, 1.5));
  const box = (list: PackRect[]) => {
    const x1 = Math.min(...list.map(r => r.x)), x2 = Math.max(...list.map(r => r.x + r.w));
    const y1 = Math.min(...list.map(r => r.y)), y2 = Math.max(...list.map(r => r.y + r.h));
    return { w: x2 - x1, h: y2 - y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
  };
  const before = box(rects), after = box(out);
  assert.ok(after.w * after.h < before.w * before.h / 4);
  assert.ok(Math.abs(after.cx - before.cx) < 1e-6 && Math.abs(after.cy - before.cy) < 1e-6);
});

test("packing is deterministic and handles empty input", () => {
  assert.deepEqual(packRects(rects, 48, 1.5), packRects(rects, 48, 1.5));
  assert.equal(packRects([], 48, 1.5).size, 0);
});

test("each top-level group moves as one piece and saved positions stay unchanged", () => {
  const concept = (id: string, groupId: string, subgroupId?: string) => ({
    id, name: id, groupId, subgroupId, definition: "A test concept definition.", parentTags: ["tag"],
    sources: [{ status: "unresolved", note: "Pending" }],
  });
  const bundle = {
    subject: SubjectSchema.parse({
      schemaVersion: 1, slug: "map", title: "Map", scope: "Test", learningGoals: ["Try"],
      defaultConceptId: "a1",
      groups: [
        { id: "a", name: "A", subgroups: [{ id: "a-sub", name: "A sub" }] },
        { id: "b", name: "B" },
      ],
    }),
    concepts: ConceptsFileSchema.parse({ concepts: [
      concept("a1", "a"), concept("a2", "a", "a-sub"), concept("b1", "b"), concept("loose", ""),
    ] }),
    taxonomy: { categories: [{ id: "tag", parents: [] }] },
    relationships: { relationships: [] },
    learningPath: { title: "Test", chapters: [] },
    layout: { mode: "manual" as const, positions: {
      a1: { x: 0, y: 0 }, a2: { x: 0, y: 300 }, b1: { x: 5000, y: 4000 }, loose: { x: -4000, y: 3000 },
    } },
  };
  const model = buildGraphModel(bundle);
  const before = JSON.stringify([...model.points]);
  const offsets = packOffsets(model, 1.5);
  for (const id of ["a1", "a2", "a-sub"]) assert.deepEqual(offsets.get(id), offsets.get("a"));
  assert.deepEqual(offsets.get("b1"), offsets.get("b"));
  assert.ok(offsets.has("loose"));
  const packed = shiftModel(model, offsets);
  assert.notDeepEqual(packed.points.get("b1"), model.points.get("b1"));
  assert.equal(JSON.stringify([...model.points]), before);
  assert.equal(shiftModel(model, offsets, 0), model);
});

function sampleBundle(layout?: DatasetBundle["layout"]): DatasetBundle {
  const concept = (id: string, groupId: string, subgroupId?: string) => ({
    id, name: id, groupId, subgroupId, definition: "A test concept definition.", parentTags: ["tag"],
    sources: [{ status: "unresolved" as const, note: "Pending" }],
  });
  return {
    subject: SubjectSchema.parse({
      schemaVersion: 1, slug: "map", title: "Map", scope: "Test", learningGoals: ["Try"],
      defaultConceptId: "a1",
      groups: [
        { id: "a", name: "A", subgroups: [{ id: "a-sub", name: "A sub" }] },
        { id: "b", name: "B" },
      ],
    }),
    concepts: ConceptsFileSchema.parse({ concepts: [
      concept("a1", "a"), concept("a2", "a", "a-sub"), concept("b1", "b"), concept("loose", ""),
    ] }),
    taxonomy: { categories: [{ id: "tag", parents: [] }] },
    relationships: { relationships: [] },
    layout,
  };
}

test("applyPackedLayoutToBundle commits packed positions without shifting on rebuild", () => {
  const bundle = sampleBundle({
    mode: "manual",
    positions: {
      a1: { x: 0, y: 0 }, a2: { x: 0, y: 300 }, b1: { x: 5000, y: 4000 }, loose: { x: -4000, y: 3000 },
    },
  });
  const beforeJson = JSON.stringify(bundle);
  const model = buildGraphModel(bundle);
  const offsets = packOffsets(model, 1.5);
  const expected = shiftModel(model, offsets);

  const committed = applyPackedLayoutToBundle(bundle, model, offsets);
  assert.equal(JSON.stringify(bundle), beforeJson, "original bundle must not be mutated");
  assert.equal(committed.layout?.mode, "manual");
  assert.equal(validateDataset(committed).ok, true);

  const rebuilt = buildGraphModel(committed);
  for (const [id, expectedBounds] of expected.boundsById) {
    const actualBounds = rebuilt.boundsById.get(id)!;
    assert.ok(actualBounds, `missing bounds for ${id}`);
    assert.ok(Math.abs(actualBounds.center.x - expectedBounds.center.x) < 1e-6, `${id} x shifted`);
    assert.ok(Math.abs(actualBounds.center.y - expectedBounds.center.y) < 1e-6, `${id} y shifted`);
  }
});

test("applyPackedLayoutToBundle switches non-manual layouts to manual and integrates with undo/redo", () => {
  const bundle = sampleBundle({ mode: "radial-groups" });
  const model = buildGraphModel(bundle);
  const offsets = packOffsets(model, 1.5);
  const expected = shiftModel(model, offsets);

  const committed = applyPackedLayoutToBundle(bundle, model, offsets);
  assert.equal(committed.layout?.mode, "manual");
  assert.equal(validateDataset(committed).ok, true);

  const rebuilt = buildGraphModel(committed);
  for (const [id, expectedPt] of expected.points) {
    const actualPt = rebuilt.points.get(id)!;
    assert.ok(Math.abs(actualPt.x - expectedPt.x) < 1e-6, `${id} x shifted`);
    assert.ok(Math.abs(actualPt.y - expectedPt.y) < 1e-6, `${id} y shifted`);
  }

  const moves = recordMove(noMoves, bundle);
  const undone = restoreMove(moves, "undo", committed)!;
  assert.ok(undone);
  assert.equal(undone.bundle.layout?.mode, "radial-groups");
  assert.deepEqual(undone.bundle.layout, bundle.layout);

  const redone = restoreMove(undone.moves, "redo", undone.bundle)!;
  assert.ok(redone);
  assert.equal(redone.bundle.layout?.mode, "manual");
  assert.deepEqual(redone.bundle.layout?.positions, committed.layout?.positions);
});
