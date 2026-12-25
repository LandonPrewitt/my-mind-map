import assert from "node:assert/strict";
import test from "node:test";
import { copyNode, pasteNode } from "../src/engine/clipboard";
import { buildGraphModel } from "../src/engine/graphModel";
import {
  blendModels, canCompact, compactGroup, keepArrangement, openSpot, resizeBoxes, resizeGroup, stretchBoxes, type ResizeSide,
} from "../src/engine/groupShape";
import { addNodeToBundle } from "../src/engine/mutations";
import { noMoves, recordMove, restoreMove } from "../src/engine/moves";
import { convertNode } from "../src/engine/nodePreview";
import { applyPackedLayoutToBundle, packOffsets } from "../src/engine/packGroups";
import { SHARED_FIELDS } from "../src/engine/sharedNodes";
import { groupTree, members, moveEntity, pin, placeNewNode, settleEdit } from "../src/engine/spatial";
import { ConceptsFileSchema, LayoutFileSchema, SubjectSchema, validateDataset, type DatasetBundle } from "../src/schema";

const spots: Record<string, [string, string | undefined, number, number]> = {
  a: ["top", "inner", 0, 0], b: ["top", "inner", 0, 90], c: ["top", undefined, 300, 0], loose: ["", undefined, 0, 1500],
};
const start: DatasetBundle = {
  subject: SubjectSchema.parse({
    schemaVersion: 1, slug: "shape", title: "Shape", scope: "Test", learningGoals: ["Try"],
    groups: [{ id: "top", name: "Top", subgroups: [{ id: "inner", name: "Inner" }] }],
  }),
  concepts: ConceptsFileSchema.parse({ concepts: Object.entries(spots).map(([id, [groupId, subgroupId]]) => ({
    id, name: id, groupId, subgroupId, definition: "", parentTags: [], sources: [],
  })) }),
  taxonomy: { categories: [] },
  relationships: { relationships: [] },
  layout: LayoutFileSchema.parse({
    mode: "manual", positions: Object.fromEntries(Object.entries(spots).map(([id, [, , x, y]]) => [id, { x, y }])),
  }),
};
const model = buildGraphModel(start);

/** Saves, reads back through the schemas like the storage server does, and rebuilds the map. */
function reload(bundle: DatasetBundle) {
  assert.deepEqual(validateDataset(bundle).errors, []);
  const saved: DatasetBundle = {
    ...bundle, subject: SubjectSchema.parse(JSON.parse(JSON.stringify(bundle.subject))),
    layout: LayoutFileSchema.parse(JSON.parse(JSON.stringify(bundle.layout))),
  };
  return { bundle: saved, model: buildGraphModel(saved) };
}
const edges = (m: typeof model, id: string) => {
  const { center, halfW, halfH } = m.boundsById.get(id)!;
  return [center.x - halfW, center.y - halfH, center.x + halfW, center.y + halfH].map(n => Math.round(n * 100) / 100);
};
const group = (bundle: DatasetBundle, id: string) => groupTree(bundle.subject.groups).get(id)!.group;
const stretch = (bundle: DatasetBundle, m: typeof model, id: string, x: number, y: number) =>
  keepArrangement(moveEntity(bundle, m, id, null, { x, y }), [m.conceptById.get(id)!.subgroupId ?? m.conceptById.get(id)!.groupId]);

test("a stretching drag shows exactly the boxes that are saved, for the group and every group around it", () => {
  for (const [x, y] of [[0, 400], [-500, 0], [0, -300], [-250, 700]]) {
    const boxes = stretchBoxes(model, ["b"], new Set(["b"]), { x, y });
    assert.deepEqual([...boxes.keys()], ["inner", "top"]);
    const after = reload(stretch(start, model, "b", x, y));
    for (const [id, box] of boxes) {
      assert.deepEqual(edges(after.model, id), [
        box.center.x - box.width / 2, box.center.y - box.height / 2, box.center.x + box.width / 2, box.center.y + box.height / 2,
      ].map(n => Math.round(n * 100) / 100));
    }
    assert.equal(after.model.conceptById.get("b")!.subgroupId, "inner");
    assert.deepEqual(after.model.points.get("a"), model.points.get("a"));
  }
});

test("a stretched group keeps its arrangement when nodes come, go or are deleted", () => {
  const far = reload(stretch(start, model, "b", 0, 600));
  assert.equal(group(far.bundle, "inner").arranged, true);
  const spot = openSpot(far.model, "inner")!;
  const added = addNodeToBundle(pin(far.bundle, far.model), {
    name: "New", definition: "", groupId: "inner", aliases: [], parentTags: [], sources: [],
  }, "concept");
  const grown = reload(placeNewNode(added.bundle, far.model, added.id, "inner", spot));
  assert.deepEqual(edges(grown.model, "inner"), edges(far.model, "inner"), "the new node uses the gap");
  for (const id of ["a", "b"]) assert.deepEqual(grown.model.points.get(id), far.model.points.get(id));

  const joined = reload(moveEntity(far.bundle, far.model, "loose", "inner", { x: 0, y: -1200 }));
  assert.equal(joined.model.conceptById.get("loose")!.subgroupId, "inner");
  for (const id of ["a", "b"]) assert.deepEqual(joined.model.points.get(id), far.model.points.get(id));
  // Without a hand-set size, the box follows its last members when the far one leaves.
  const left = reload(moveEntity(far.bundle, far.model, "b", "", { x: 0, y: 1500 }));
  assert.ok(left.model.boundsById.get("inner")!.halfH < far.model.boundsById.get("inner")!.halfH);
});

test("every handle resizes its own side, never past the contents, and groups around it follow", () => {
  for (const side of ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as ResizeSide[]) {
    const out = { x: side.includes("w") ? -200 : 200, y: side.includes("n") ? -200 : 200 };
    const before = edges(model, "inner");
    const expected = [
      before[0] - (side.includes("w") ? 200 : 0), before[1] - (side.includes("n") ? 200 : 0),
      before[2] + (side.includes("e") ? 200 : 0), before[3] + (side.includes("s") ? 200 : 0),
    ];
    const { center, width, height } = resizeBoxes(model, "inner", side, out).get("inner")!;
    assert.deepEqual([center.x - width / 2, center.y - height / 2, center.x + width / 2, center.y + height / 2], expected);

    const big = reload(resizeGroup(start, model, "inner", side, out));
    const [l, t, r, b] = edges(big.model, "inner"), [L, T, R, B] = edges(big.model, "top");
    assert.ok(Math.abs(r - l - (expected[2] - expected[0])) < 0.1 && Math.abs(b - t - (expected[3] - expected[1])) < 0.1);
    assert.ok(L < l && T < t && R > r && B > b);

    const small = reload(resizeGroup(big.bundle, big.model, "inner", side, { x: -out.x * 9, y: -out.y * 9 }));
    assert.equal(group(small.bundle, "inner").size, undefined, "back at its contents, it has no size of its own");
    assert.equal(small.model.boundsById.get("inner")!.halfW, model.boundsById.get("inner")!.halfW);
  }
});

test("a hand-set size survives moving the group and moving nodes inside it, and grows when needed", () => {
  const big = reload(resizeGroup(start, model, "inner", "sw", { x: -300, y: 300 }));
  const { halfW, halfH } = big.model.boundsById.get("inner")!;
  const moved = reload(moveEntity(big.bundle, big.model, "top", "", { x: 40, y: -900 }));
  assert.deepEqual(edges(moved.model, "inner"), edges(big.model, "inner").map((n, i) => n + (i % 2 ? -900 : 40)));
  const inside = reload(moveEntity(big.bundle, big.model, "a", "inner", { x: -100, y: 200 }));
  assert.deepEqual(edges(inside.model, "inner"), edges(big.model, "inner"));
  const past = reload(stretch(big.bundle, big.model, "a", -900, 0));
  assert.ok(past.model.boundsById.get("inner")!.halfW > halfW);
  assert.equal(past.model.boundsById.get("inner")!.halfH, halfH);
  assert.equal(group(past.bundle, "inner").size!.width, past.model.boundsById.get("inner")!.halfW * 2);
  // Settling again changes nothing, so reloads and later moves start from the same place.
  assert.deepEqual(reload(settleEdit(pin(past.bundle, past.model), past.model)).model.boundsById, past.model.boundsById);
});

test("compact tidies nested groups, forgets hand-set sizes, keeps the corner, and undoes in one step", () => {
  const loose = reload(stretch(start, model, "b", -400, 500));
  const messy = reload(resizeGroup(loose.bundle, loose.model, "top", "se", { x: 400, y: 200 }));
  assert.equal(canCompact(messy.model, "top"), true);
  const moves = recordMove(noMoves, messy.bundle);
  const tidy = reload(compactGroup(messy.bundle, messy.model, "top"));
  assert.deepEqual(edges(tidy.model, "top").slice(0, 2), edges(messy.model, "top").slice(0, 2));
  for (const id of ["top", "inner"]) {
    assert.equal(group(tidy.bundle, id).size, undefined);
    assert.equal(group(tidy.bundle, id).arranged, undefined);
    assert.equal(canCompact(tidy.model, id), false, "nothing is left to gather");
  }
  const at = (id: string) => tidy.model.points.get(id)!;
  assert.ok(at("a").y < at("b").y || (at("a").y === at("b").y && at("a").x < at("b").x), "reading order stays");
  assert.deepEqual(tidy.model.points.get("loose"), messy.model.points.get("loose"));

  const undone = restoreMove(moves, "undo", tidy.bundle)!;
  assert.deepEqual(reload(undone.bundle).model.boundsById, messy.model.boundsById);
  assert.deepEqual(group(undone.bundle, "top").size, group(messy.bundle, "top").size);
  const redone = restoreMove(undone.moves, "redo", undone.bundle)!;
  assert.deepEqual(reload(redone.bundle).model.boundsById, tidy.model.boundsById);
});

test("only a group with room to give, or shaped by hand, offers to compact", () => {
  const tidy = reload(compactGroup(start, model, "top"));
  assert.equal(canCompact(tidy.model, "top"), false);
  assert.equal(canCompact(tidy.model, "a"), false);
  assert.equal(canCompact(reload(resizeGroup(tidy.bundle, tidy.model, "inner", "e", { x: 30, y: 0 })).model, "top"), true);
});

test("copies, whole-map packing and becoming a node handle the size", () => {
  const big = reload(resizeGroup(start, model, "inner", "e", { x: 300, y: 0 }));
  const { halfW } = big.model.boundsById.get("inner")!;
  const pasted = pasteNode(big.bundle, big.model, copyNode(big.bundle, big.model, "top"), { x: 5000, y: 0 });
  const copy = reload(pasted.bundle);
  const inner = [...members(copy.model, pasted.id)].find(id => id.startsWith("inner"))!;
  assert.notEqual(inner, "inner");
  assert.ok(Math.abs(copy.model.boundsById.get(inner)!.halfW - halfW) < 1e-6);

  const packed = reload(applyPackedLayoutToBundle(big.bundle, big.model, packOffsets(big.model, 1.5)));
  assert.ok(Math.abs(packed.model.boundsById.get("inner")!.halfW - halfW) < 1e-6);

  const node = convertNode(pin(big.bundle, big.model), big.model, "inner");
  assert.ok(!("size" in node.concepts.concepts.find(c => c.id === "inner")!));
  const back = restoreMove(recordMove(noMoves, big.bundle), "undo", node)!.bundle;
  assert.deepEqual(group(back, "inner").size, group(big.bundle, "inner").size);
  assert.ok(!SHARED_FIELDS.some(field => (field as string) === "size" || (field as string) === "arranged"));
});

test("a map glides from one arrangement to the next, sizes included", () => {
  const big = buildGraphModel(resizeGroup(start, model, "top", "e", { x: 200, y: 0 }));
  const width = (m: typeof model) => m.containers.find(b => b.id === "top")!.width;
  assert.equal(width(blendModels(model, big, 0)), width(model));
  assert.equal(width(blendModels(model, big, 0.5)), width(model) + 100);
  assert.equal(blendModels(model, big, 1), big);
});
