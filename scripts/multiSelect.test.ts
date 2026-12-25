import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { buildGraphModel } from "../src/engine/graphModel";
import { noMoves, recordMove, restoreMove } from "../src/engine/moves";
import { groupTree, itemsInBox, moveEntity, outermost, willDissolveGroups } from "../src/engine/spatial";
import { ConceptsFileSchema, LayoutFileSchema, SubjectSchema, validateDataset, type DatasetBundle, type Point } from "../src/schema";
import { HOLD_MS, useMapDrag } from "../src/useMapDrag";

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

test("the box selects what it at least half covers, drawn from any corner", () => {
  const [p, q] = around("d", "e");
  assert.deepEqual(itemsInBox(model, p, q).sort(), ["d", "e"]);
  assert.deepEqual(itemsInBox(model, q, p).sort(), ["d", "e"]);
  assert.deepEqual(itemsInBox(model, { x: q.x, y: p.y }, { x: p.x, y: q.y }).sort(), ["d", "e"]);
  assert.deepEqual(itemsInBox(model, p, { x: q.x - 5, y: q.y }).sort(), ["d", "e"]);
  // Half of the area counts, not half of each side.
  const { center, halfW, halfH } = model.boundsById.get("d")!;
  const corner = { x: center.x - halfW, y: center.y - halfH };
  assert.deepEqual(itemsInBox(model, corner, { x: center.x, y: center.y + halfH }), ["d"]);
  assert.deepEqual(itemsInBox(model, corner, { x: center.x - 1, y: center.y + halfH }), []);
  assert.deepEqual(itemsInBox(model, corner, { x: center.x + halfW * 0.3, y: center.y + halfH * 0.3 }), []);
  assert.deepEqual(itemsInBox(model, { x: 5000, y: 0 }, { x: 5000, y: 0 }), []);
});

test("a covered group stands for its contents, and a partly covered group leaves its nodes selectable", () => {
  assert.deepEqual(itemsInBox(model, ...around("top", "d")).sort(), ["d", "top"]);
  assert.deepEqual(itemsInBox(model, ...around("inner")), ["inner"]);
  assert.deepEqual(itemsInBox(model, ...around("a", "b")).sort(), ["a", "b"]);
  const { center, halfW, halfH } = model.boundsById.get("top")!;
  const left = center.x - halfW - 1, y = center.y - halfH - 1, bottom = center.y + halfH + 1;
  assert.deepEqual(itemsInBox(model, { x: left, y }, { x: center.x + 1, y: bottom }), ["top"]);
  assert.ok(!itemsInBox(model, { x: left, y }, { x: center.x - 5, y: bottom }).includes("top"));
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

test("a box that starts inside a group never selects that group or the ones around it", () => {
  const far = { x: 5000, y: 5000 }, back = { x: -5000, y: -5000 };
  const inTop = around("inner", "c")[0], inInner = around("a", "b")[0];
  // Everything beyond the starting group can still be selected, including nested groups and other groups.
  assert.deepEqual(itemsInBox(model, inTop, far).sort(), ["c", "d", "e", "inner", "other"]);
  assert.deepEqual(itemsInBox(model, inInner, far).sort(), ["a", "b", "c", "d", "e", "other"]);
  assert.deepEqual(itemsInBox(model, back, far).sort(), ["d", "e", "other", "top"]);
});

/** Runs the real gesture code with stand-in pointer events and a clock the test controls. */
function gestures({ on = "", title = false, enabled = true, selection = [] as string[], keys = {}, side = "" } = {}) {
  let saved: DatasetBundle | undefined;
  const log: string[] = [];
  let map!: ReturnType<typeof useMapDrag>;
  function Probe() {
    map = useMapDrag(model, bundle, enabled, { current: { x: 0, y: 0, k: 1 } }, 1, cam => log.push(`pan ${cam.x},${cam.y}`),
      async next => {
        saved = next;
        const after = buildGraphModel(next);
        log.push("move " + model.concepts.filter(c => after.boundsById.get(c.id)!.center.y !== model.boundsById.get(c.id)!.center.y)
          .map(c => c.id).join());
      }, () => {}, {
        selection, boxModel: model, spaceHeld: false,
        onCover: ids => log.push("cover " + ids.join()), onSelect: ids => log.push("select " + ids.join()),
      });
    return null;
  }
  renderToString(createElement(Probe));
  const svg = {
    parentElement: { getBoundingClientRect: () => ({ left: 0, top: 0 }) }, setPointerCapture() {}, closest: () => null, matches: () => false,
  };
  // What the press lands on: a group's box, its title, or the bare map.
  const target = !on ? svg : {
    closest: () => ({ getAttribute: (name: string) => name === (side ? "data-resize" : model.conceptById.has(on) ? "data-concept" : "data-cluster") ? on : name === "data-side" ? side : null }),
    matches: () => !title,
  };
  const at = (p: Point) => ({
    pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true, clientX: p.x, clientY: p.y, target, currentTarget: svg, ...keys,
  }) as unknown as Parameters<typeof map.start>[0];
  return {
    log, saved: () => saved, press: (p: Point) => map.start(at(p)), move: (p: Point) => map.update(at(p)),
    release: (p: Point) => map.finish(at(p)), cancel: (p: Point) => map.cancel(at(p)),
  };
}

test("only a press held still long enough draws a box; an earlier drag moves the map until release", t => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const p = { x: 0, y: -500 };

  const quick = gestures();
  quick.press(p);
  mock.timers.tick(HOLD_MS - 1);
  quick.move({ x: 10, y: -500 });
  mock.timers.tick(HOLD_MS * 2);
  quick.move({ x: 20, y: -495 });
  assert.equal(quick.release({ x: 20, y: -495 }), false);
  assert.deepEqual(quick.log, ["pan 10,0", "pan 20,5", "pan 20,5"]);

  const held = gestures(), [corner, q] = around("d", "e");
  held.press(corner);
  held.move({ x: corner.x + 2, y: corner.y + 2 });
  mock.timers.tick(HOLD_MS);
  held.move(q);
  held.release(q);
  assert.deepEqual(held.log, ["cover ", "cover d,e", "select d,e"]);

  // Without a drag, both a quick press and a held one are plain clicks.
  for (const wait of [0, HOLD_MS]) {
    const click = gestures();
    click.press(p);
    mock.timers.tick(wait);
    assert.equal(click.release(p), true);
    mock.timers.tick(HOLD_MS);
    click.move({ x: 50, y: 0 });
    assert.deepEqual(click.log, wait ? ["cover "] : []);
  }
});

test("the box reports what it covers only when that changes, and selects exactly that", t => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const [p, onlyD] = around("d"), [, both] = around("d", "e"), [top, topEnd] = around("top");
  const draw = gestures();
  draw.press(p);
  mock.timers.tick(HOLD_MS);
  assert.deepEqual(draw.log, ["cover "], "the box takes over the selection before it is dragged");
  for (const to of [{ x: p.x + 9, y: p.y + 9 }, { x: p.x + 12, y: p.y + 12 }, onlyD, both, { x: both.x + 3, y: both.y }, onlyD])
    draw.move(to);
  draw.release(onlyD);
  assert.deepEqual(draw.log, ["cover ", "cover d", "cover d,e", "cover d", "select d"]);

  // A covered group stands for its contents. Cancelling takes the highlight away and selects nothing.
  const cancelled = gestures();
  cancelled.press(top);
  mock.timers.tick(HOLD_MS);
  cancelled.move(topEnd);
  cancelled.cancel(topEnd);
  assert.equal(cancelled.release(topEnd), false);
  assert.deepEqual(cancelled.log, ["cover ", "cover top", "cover "]);
});

test("holding inside a group draws a box that selects its items without moving the group", t => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());

  // From a top-level group, a nested group, and one that is already part of a selection; editable or not.
  for (const [on, items] of [["top", ["inner", "c"]], ["inner", ["a", "b"]]] as const)
    for (const options of [{}, { selection: [on, "d"] }, { enabled: false }]) {
      const held = gestures({ on, ...options }), [p, q] = around(...items);
      held.press(p);
      mock.timers.tick(HOLD_MS);
      held.move(q);
      assert.equal(held.release(q), false);
      assert.deepEqual(held.log, ["cover ", "cover " + items.join(), "select " + items.join()]);
    }

  const cancelled = gestures({ on: "inner" }), [p, q] = around("a", "b");
  cancelled.press(p);
  mock.timers.tick(HOLD_MS);
  cancelled.move(q);
  cancelled.cancel(q);
  cancelled.move({ x: q.x, y: q.y + 50 });
  cancelled.release(q);
  assert.deepEqual(cancelled.log, ["cover ", "cover a,b", "cover "]);

  const click = gestures({ on: "inner" });
  click.press(p);
  mock.timers.tick(HOLD_MS);
  assert.equal(click.release(p), true);
  assert.deepEqual(click.log, ["cover "]);
});

test("a quick drag, the title, Shift and Alt still move the group", t => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const p = { x: 0, y: -60 }, q = { x: 0, y: 640 };
  for (const [wait, options, log] of [
    [HOLD_MS - 1, { on: "top" }, ["move a,b,c"]],
    [HOLD_MS - 1, { on: "top", selection: ["top", "d"] }, ["move a,b,c,d"]],
    [HOLD_MS - 1, { on: "top", enabled: false }, ["pan 0,10", "pan 0,700", "pan 0,700"]],
    [HOLD_MS, { on: "top", title: true }, ["move a,b,c"]],
    [HOLD_MS, { on: "top", keys: { shiftKey: true } }, ["move a,b,c"]],
    [HOLD_MS, { on: "top", keys: { altKey: true } }, ["move a,b,c"]],
  ] as const) {
    const drag = gestures({ ...options, selection: "selection" in options ? [...options.selection] : [] });
    drag.press(p);
    mock.timers.tick(wait);
    drag.move({ x: 0, y: p.y + 10 });
    mock.timers.tick(HOLD_MS * 2);
    drag.move(q);
    drag.release(q);
    assert.deepEqual(drag.log, log);
  }
});

test("Ctrl or Cmd keeps a dragged item in its group and marks the group as arranged by hand", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const p = { x: 0, y: 0 }, q = { x: 0, y: 3000 };
  for (const [keys, parent] of [[{}, ""], [{ ctrlKey: true }, "inner"], [{ metaKey: true }, "inner"], [{ ctrlKey: true, shiftKey: true }, "inner"]] as const) {
    const drag = gestures({ on: "a", keys });
    drag.press(p);
    drag.move(q);
    drag.release(q);
    const c = drag.saved()!.concepts.concepts.find(c => c.id === "a")!;
    assert.equal(c.subgroupId ?? c.groupId, parent);
    assert.equal(groupTree(drag.saved()!.subject.groups).get("inner")!.group.arranged, parent ? true : undefined);
  }
});

test("dragging a resize handle sizes the group and never counts as a click", () => {
  const drag = gestures({ on: "top", side: "e" });
  drag.press({ x: 0, y: 0 });
  drag.move({ x: 100, y: 30 });
  assert.equal(drag.release({ x: 100, y: 30 }), false);
  const { halfW, halfH } = model.boundsById.get("top")!;
  assert.deepEqual(groupTree(drag.saved()!.subject.groups).get("top")!.group.size, { width: halfW * 2 + 100, height: halfH * 2 });
  const still = gestures({ on: "top", side: "e" });
  still.press({ x: 0, y: 0 });
  assert.equal(still.release({ x: 0, y: 0 }), false);
  assert.equal(still.saved(), undefined);
});
