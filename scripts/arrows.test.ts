import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { shouldRemoveArrow, shouldToggleArrows } from "../src/engine/arrowKeys";
import { arrowShape, forwardAngle, pickSides, routeArrows, shownThickness, spread } from "../src/engine/arrowRoutes";
import { arrowsOf, connect, dropBrokenArrows, restyle, withArrows } from "../src/engine/arrows";
import { copyNode, pasteNode } from "../src/engine/clipboard";
import { buildGraphModel, type NodeBounds } from "../src/engine/graphModel";
import { noMoves, recordMove, restoreMove } from "../src/engine/moves";
import { deleteConceptFromBundle, dissolveGroup } from "../src/engine/mutations";
import { convertNode } from "../src/engine/nodePreview";
import { moveEntity, pin, settleEdit } from "../src/engine/spatial";
import { ArrowsFileSchema, SubjectSchema, ConceptsFileSchema, validateDataset, type Arrow, type DatasetBundle } from "../src/schema";
import { createStorageMiddleware } from "../vite-plugin-kg-storage";

/** Two top-level groups, one holding a nested group, plus a node outside. */
function map(pairs: [string, string][] = []): DatasetBundle {
  const bundle: DatasetBundle = {
    subject: SubjectSchema.parse({
      schemaVersion: 1, slug: "map", title: "Map", scope: "Test", learningGoals: ["Try"],
      groups: [{ id: "left", name: "Left", subgroups: [{ id: "nested", name: "Nested" }] }, { id: "right", name: "Right" }],
    }),
    concepts: ConceptsFileSchema.parse({ concepts: [
      ["a", "left", undefined], ["b", "left", "nested"], ["c", "right", undefined], ["d", "right", undefined], ["free", "", undefined],
    ].map(([id, groupId, subgroupId]) => ({ id, name: id, groupId, subgroupId, definition: "", parentTags: [], sources: [] })) }),
    relationships: { relationships: [] },
    taxonomy: { categories: [] },
    layout: { mode: "manual", positions: {
      a: { x: 0, y: 0 }, b: { x: 0, y: 260 }, c: { x: 800, y: 0 }, d: { x: 800, y: 200 }, free: { x: 400, y: 700 },
    } },
  };
  let arrows: Arrow[] = [];
  for (const [from, to] of pairs) arrows = connect(arrows, from, to).arrows;
  return withArrows(bundle, arrows);
}
const pairsOf = (bundle: DatasetBundle) => arrowsOf(bundle).map(({ from, to }) => `${from}>${to}`);

const box = (x: number, y: number, halfW = 111, halfH = 34): NodeBounds => ({ center: { x, y }, halfW, halfH });
const arrow = (id: string, from: string, to: string, thickness = 8, shape?: "straight") => ({ id, from, to, thickness, shape });

test("drawing makes a thick, solid, one-way arrow in the default color", () => {
  const { arrows, id } = connect([], "a", "c");
  assert.deepEqual(arrows, [{ id, from: "a", to: "c", direction: "forward", line: "solid", thickness: 10 }]);
});

test("one node can have many arrows, but no arrow to itself and no exact repeats", () => {
  const bundle = map([["a", "c"], ["a", "d"], ["a", "right"], ["b", "c"], ["c", "a"]]);
  assert.deepEqual(pairsOf(bundle), ["a>c", "a>d", "a>right", "b>c", "c>a"]);
  assert.equal(new Set(arrowsOf(bundle).map((item) => item.id)).size, 5);
  const list = arrowsOf(bundle);
  assert.equal(connect(list, "a", "a").arrows, list);
  const again = connect(list, "a", "d");
  assert.equal(again.arrows, list);
  assert.equal(again.id, list[1].id);
  const afterDelete = connect(list.slice(1), "free", "a");
  assert.ok(!list.slice(1).some((item) => item.id === afterDelete.id));
});

test("a style change touches one arrow and can go back to the default color", () => {
  const list = arrowsOf(map([["a", "c"], ["a", "d"]]));
  const styled = restyle(list, list[0].id, { color: "#54c8ed", line: "dotted", direction: "both", shape: "straight", thickness: 14 });
  assert.equal(styled[1], list[1]);
  ArrowsFileSchema.parse({ arrows: styled });
  const plain = restyle(styled, list[0].id, { color: undefined });
  assert.equal(JSON.parse(JSON.stringify(plain[0])).color, undefined);
});

test("maps without arrows stay exactly as they were", () => {
  const bundle = map();
  assert.equal("arrows" in bundle, false);
  assert.equal(dropBrokenArrows(bundle), bundle);
  assert.equal("arrows" in deleteConceptFromBundle(bundle, "a"), false);
  assert.equal("arrows" in withArrows(map([["a", "c"]]), []), false);
});

test("broken arrows are a warning and get dropped, never an error", () => {
  const good = map([["a", "c"]]);
  const bad = withArrows(good, [...arrowsOf(good), { ...arrowsOf(good)[0], from: "d" },
    ...connect([], "a", "gone").arrows.map((item) => ({ ...item, id: "x" })),
    { ...arrowsOf(good)[0], id: "y", to: "a" }]);
  const result = validateDataset(bad);
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.filter((issue) => issue.code === "BROKEN_ARROW").length, 3);
  assert.deepEqual(pairsOf(dropBrokenArrows(bad)), ["a>c"]);
  assert.equal(validateDataset(good).warnings.some((issue) => issue.code === "BROKEN_ARROW"), false);
});

test("deleting a node or group removes its arrows and no others", () => {
  const bundle = map([["a", "c"], ["c", "d"], ["nested", "right"], ["free", "nested"], ["b", "free"]]);
  assert.deepEqual(pairsOf(deleteConceptFromBundle(bundle, "c")), ["nested>right", "free>nested", "b>free"]);
  assert.deepEqual(pairsOf(dissolveGroup(bundle, "nested", false)), ["a>c", "c>d", "b>free"]);
  // The last child leaves, so its group becomes a single node under the same id and keeps its arrows.
  assert.deepEqual(pairsOf(deleteConceptFromBundle(bundle, "b")), ["a>c", "c>d", "nested>right", "free>nested"]);
});

test("arrows survive conversions, moves, and undo and redo", () => {
  const bundle = map([["a", "nested"], ["free", "c"], ["right", "a"]]);
  const model = buildGraphModel(bundle);
  const before = pairsOf(bundle);
  assert.deepEqual(pairsOf(convertNode(pin(bundle, model), model, "nested")), before);
  assert.deepEqual(pairsOf(convertNode(pin(bundle, model), model, "free")), before);
  // Dropping a node onto another turns the target into a group.
  const moved = moveEntity(bundle, model, "free", "c", { x: 0, y: 0 });
  assert.deepEqual(pairsOf(moved), before);
  const undone = restoreMove(recordMove(noMoves, bundle), "undo", moved)!;
  assert.deepEqual(pairsOf(undone.bundle), before);
  assert.deepEqual(pairsOf(restoreMove(undone.moves, "redo", undone.bundle)!.bundle), before);
  // An arrow drawn after the move is still there when the move is undone.
  const later = withArrows(moved, connect(arrowsOf(moved), "d", "free").arrows);
  assert.deepEqual(pairsOf(restoreMove(recordMove(noMoves, bundle), "undo", later)!.bundle), [...before, "d>free"]);
  assert.deepEqual(validateDataset(settleEdit(moved, model, "free")).errors, []);
});

test("copying a group copies the arrows inside it, under new ids", () => {
  const bundle = map([["a", "nested"], ["left", "b"], ["a", "c"]]);
  const model = buildGraphModel(bundle);
  const pasted = pasteNode(bundle, model, copyNode(bundle, model, "left"), { x: 0, y: 3000 }).bundle;
  assert.deepEqual(pairsOf(pasted), ["a>nested", "left>b", "a>c", "a-2>nested-2", "left-2>b-2"]);
  assert.equal(new Set(arrowsOf(pasted).map((item) => item.id)).size, 5);
  assert.deepEqual(dropBrokenArrows(pasted), pasted);
  assert.deepEqual(pairsOf(pasteNode(bundle, model, copyNode(bundle, model, "c"), { x: 0, y: 3000 }).bundle), pairsOf(bundle));
});

test("arrows leave from the side that faces the other end", () => {
  const from = box(0, 0);
  assert.deepEqual(pickSides(from, box(600, 40)), { start: "right", end: "left" });
  assert.deepEqual(pickSides(from, box(-600, 40)), { start: "left", end: "right" });
  assert.deepEqual(pickSides(from, box(50, 400)), { start: "bottom", end: "top" });
  assert.deepEqual(pickSides(from, box(50, -400)), { start: "top", end: "bottom" });
  assert.deepEqual([box(600, 0), box(0, 400), box(-600, 0), box(0, -400)].map((to) => forwardAngle(from, to)), [0, 90, 180, 270]);
  // Boxes that nearly meet at their corners get one bend instead of a squeezed S.
  assert.deepEqual(pickSides(from, box(260, -65)), { start: "top", end: "left" });
  // Touching boxes leave no room between them, so the arrow goes around.
  assert.equal(pickSides(from, box(0, 68)).loop, true);
});

test("ends sit on the edges and face each other", () => {
  const boxes = new Map([["a", box(0, 0)], ["b", box(600, 0)]]);
  const { start, end, length } = routeArrows([arrow("x", "a", "b", 8, "straight")], boxes).get("x")!;
  assert.deepEqual(start, { x: 111, y: 0, nx: 1, ny: 0 });
  assert.deepEqual(end, { x: 489, y: 0, nx: -1, ny: 0 });
  assert.ok(Math.abs(length - 378) < 0.01);
  boxes.set("b", box(0, -500));
  const moved = routeArrows([arrow("x", "a", "b", 8, "straight")], boxes).get("x")!;
  assert.deepEqual([moved.start.y, moved.end.y], [-34, -466]);
});

test("an arrow between a group and something inside it stays inside the group", () => {
  const group = box(0, 0, 400, 300), child = box(-150, 100);
  const boxes = new Map([["group", group], ["child", child]]);
  for (const [from, to] of [["group", "child"], ["child", "group"]]) {
    const { start, end } = routeArrows([arrow("x", from, to)], boxes).get("x")!;
    for (const point of [start, end]) {
      assert.ok(Math.abs(point.x) <= 400 && Math.abs(point.y) <= 300);
    }
    // Each end leaves toward the other one.
    assert.ok((end.x - start.x) * start.nx + (end.y - start.y) * start.ny > 0);
    assert.ok((start.x - end.x) * end.nx + (start.y - end.y) * end.ny > 0);
  }
});

test("arrows on one side spread out, and opposite arrows run side by side", () => {
  const boxes = new Map([["a", box(0, 0)], ["b", box(600, 0)], ["c", box(600, -200)], ["d", box(600, 200)]]);
  const routes = routeArrows([arrow("d", "a", "d"), arrow("b", "a", "b"), arrow("c", "a", "c")], boxes);
  const y = ["c", "b", "d"].map((id) => routes.get(id)!.start.y);
  assert.ok(y[0] < y[1] && y[1] < y[2], y.join());
  assert.ok(y.every((value) => Math.abs(value) <= 34));
  const pair = routeArrows([arrow("go", "a", "b"), arrow("back", "b", "a")], boxes);
  const go = pair.get("go")!, back = pair.get("back")!;
  assert.equal(go.start.y, go.end.y);
  assert.equal(back.start.y, back.end.y);
  assert.ok(Math.abs(go.start.y - back.start.y) >= 16);
});

test("spreading keeps the order, the spacing and the limits", () => {
  assert.deepEqual(spread([0, 50], [10, 10], -100, 100), [0, 50]);
  assert.deepEqual(spread([0, 0], [10, 10], -100, 100), [-5, 5]);
  assert.deepEqual(spread([98, 99, 100], [10, 10, 10], -100, 100), [80, 90, 100]);
  assert.deepEqual(spread([0, 0, 0], [50, 50, 50], -10, 10), [-10, 0, 10]);
});

test("an arrow between groups that nearly touch reaches over their edges, but never into a node", () => {
  const group = (x: number) => ({ ...box(x, 0, 200, 200), isGroup: true });
  const groups = routeArrows([arrow("x", "a", "b")], new Map([["a", group(0)], ["b", group(424)]])).get("x")!;
  assert.deepEqual([groups.start.x, groups.end.x], [178, 246]);
  const mixed = routeArrows([arrow("x", "a", "b")], new Map([["a", group(0)], ["b", box(335, 0)]])).get("x")!;
  assert.deepEqual([mixed.start.x, mixed.end.x], [178, 224]);
  const apart = routeArrows([arrow("x", "a", "b")], new Map([["a", group(0)], ["b", group(500)]])).get("x")!;
  assert.deepEqual([apart.start.x, apart.end.x], [200, 300]);
});

/** Points on the drawn line. */
function along(route: ReturnType<typeof routeArrows> extends Map<string, infer R> ? R : never) {
  const line = arrowShape(route, { direction: "none", thickness: 8, line: "solid" }).line;
  const [a, b, c, d] = [...line.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((match) => [Number(match[1]), Number(match[2])]);
  return [0, 0.25, 0.5, 0.75, 1].map((t) => [0, 1].map((axis) =>
    (1 - t) ** 3 * a[axis] + 3 * (1 - t) ** 2 * t * b[axis] + 3 * (1 - t) * t * t * c[axis] + t ** 3 * d[axis]));
}
/** How far the drawn line strays from the straight line between its ends. */
function bend(points: number[][]) {
  const [[x1, y1], [x2, y2]] = [points[0], points.at(-1)!];
  return Math.max(...points.map(([x, y]) => Math.abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / Math.hypot(x2 - x1, y2 - y1)));
}

test("a straight arrow is one straight line wherever its ends are, and a curved one bends", () => {
  const group = { ...box(0, 0, 400, 300), isGroup: true };
  for (const [name, a, b] of [
    ["side by side", box(0, 0), box(600, 0)], ["diagonal", box(0, 0), box(600, 400)], ["stacked", box(0, 0), box(0, 400)],
    ["corner", box(0, 0), box(260, -110)], ["group to a node inside", group, box(-90, 60)],
  ] as const) {
    const boxes = new Map([["a", a], ["b", b]]);
    const straight = routeArrows([arrow("x", "a", "b", 8, "straight")], boxes).get("x")!;
    assert.ok(bend(along(straight)) < 0.05, name);
    // The heads point along the line.
    assert.ok(Math.abs(straight.start.nx + straight.end.nx) < 1e-9 && Math.abs(straight.start.ny + straight.end.ny) < 1e-9, name);
    if (name === "group to a node inside") continue;
    const curved = routeArrows([arrow("x", "a", "b")], boxes).get("x")!;
    assert.ok(bend(along(curved)) > 5, name);
    assert.deepEqual([curved.start.x, curved.start.y], [straight.start.x, straight.start.y], name);
  }
});

test("curved opposite arrows bow apart, and straight ones stay parallel", () => {
  const boxes = new Map([["a", box(0, 0)], ["b", box(600, 0)]]);
  for (const [first, second] of [[["a", "b"], ["b", "a"]], [["b", "a"], ["a", "b"]]]) {
    const curved = routeArrows([arrow("1", first[0], first[1]), arrow("2", second[0], second[1])], boxes);
    const middle = curved.get("2")!.middle.y - curved.get("1")!.middle.y;
    assert.ok(middle > curved.get("2")!.start.y - curved.get("1")!.start.y + 20);
    const straight = routeArrows([arrow("1", first[0], first[1], 8, "straight"), arrow("2", second[0], second[1], 8, "straight")], boxes);
    assert.ok(straight.get("2")!.middle.y - straight.get("1")!.middle.y >= 16);
    assert.ok([...straight.values()].every((route) => bend(along(route)) < 0.05));
  }
});

test("a curve changes smoothly as a node moves past", () => {
  let last: { x: number; y: number } | undefined;
  for (let y = -160; y <= 160; y += 2) {
    const { middle } = routeArrows([arrow("x", "a", "b")], new Map([["a", box(0, 0)], ["b", box(600, y)]])).get("x")!;
    if (last) assert.ok(Math.hypot(middle.x - last.x, middle.y - last.y) < 6, String(y));
    last = middle;
  }
});

test("arrows without a box on the map are left out", () => {
  const boxes = new Map([["a", box(0, 0)], ["b", box(600, 0)]]);
  assert.deepEqual([...routeArrows([arrow("x", "a", "b"), arrow("y", "a", "hidden")], boxes).keys()], ["x"]);
});

test("heads match the direction and grow with the thickness", () => {
  const boxes = new Map([["a", box(0, 0)], ["b", box(900, 0)]]);
  const route = routeArrows([arrow("x", "a", "b")], boxes).get("x")!;
  const shape = (direction: Arrow["direction"], thickness = 8, line: Arrow["line"] = "solid") =>
    arrowShape(route, { direction, thickness, line });
  const tipsAt = (heads: string) => [...heads.matchAll(/M(-?[\d.]+)/g)].map((match) => Number(match[1]) > 450 ? "b" : "a");
  assert.deepEqual(tipsAt(shape("forward").heads), ["b"]);
  assert.deepEqual(tipsAt(shape("backward").heads), ["a"]);
  assert.deepEqual(tipsAt(shape("both").heads), ["b", "a"]);
  assert.equal(shape("none").heads, "");
  const spanOf = (heads: string) => {
    const x = [...heads.matchAll(/[ML](-?[\d.]+)/g)].map((match) => Number(match[1]));
    return Math.max(...x) - Math.min(...x);
  };
  assert.ok(spanOf(shape("forward", 20).heads) > spanOf(shape("forward", 8).heads) * 1.8);
  // The line, with its round end, stops short of the tip.
  for (const thickness of [3, 8, 28]) {
    const { line, heads, width } = shape("forward", thickness);
    const lineEnd = Number(line.split(" ").at(-2)), tip = Number(heads.match(/M(-?[\d.]+)/)![1]);
    assert.ok(lineEnd + width / 2 < tip, `${thickness}: ${lineEnd} ${tip}`);
  }
  assert.equal(shape("forward").dots, 0);
  assert.ok(shape("forward", 8, "dotted").dots > 10);
});

test("a short arrow shrinks to fit between its boxes", () => {
  const boxes = new Map([["a", box(0, 0)], ["b", box(244, 0)]]);
  const route = routeArrows([arrow("x", "a", "b", 28)], boxes).get("x")!;
  const { width, heads } = arrowShape(route, { direction: "both", thickness: 28, line: "solid" });
  assert.ok(width < 8 && width > 2);
  for (const [, x] of heads.matchAll(/[ML](-?[\d.]+)/g)) assert.ok(Number(x) > 111 && Number(x) < 133);
});

test("arrows keep their size on screen from far away", () => {
  assert.equal(shownThickness(8, 1), 8);
  assert.equal(shownThickness(8, 0.225) * 0.225, shownThickness(8, 0.45) * 0.45);
  assert.ok(shownThickness(8, 0.01) <= 28);
});

test("A toggles drawing and Backspace or Delete removes, but not while typing", () => {
  const ready = { isDragging: false, hasModal: false, isEditableTarget: false };
  assert.ok(shouldToggleArrows({ key: "a" }, ready));
  assert.ok(shouldToggleArrows({ key: "A" }, ready));
  assert.ok(!shouldToggleArrows({ key: "a", ctrlKey: true }, ready));
  assert.ok(!shouldToggleArrows({ key: "a" }, { ...ready, isEditableTarget: true }));
  assert.ok(!shouldToggleArrows({ key: "a", repeat: true }, ready));
  assert.ok(shouldRemoveArrow({ key: "Backspace" }, ready) && shouldRemoveArrow({ key: "Delete" }, ready));
  assert.ok(!shouldRemoveArrow({ key: "Delete" }, { ...ready, isEditableTarget: true }));
});

test("the local server saves, loads, clones and clears arrows", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "kg-arrows-"));
  const before = process.env.KG_DATA_DIR;
  process.env.KG_DATA_DIR = path.join(root, "data");
  await fs.mkdir(path.join(root, "repo", "demo"), { recursive: true });
  const handle = createStorageMiddleware(path.join(root, "repo"));
  const server = http.createServer((req, res) => handle(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/graphs/`;
  const file = path.join(root, "data", "graphs", "map", "arrows.json");
  const put = (bundle: DatasetBundle) => fetch(base + "map", { method: "PUT", body: JSON.stringify(bundle) });
  const get = async (slug: string) => ((await (await fetch(base + slug)).json()) as { bundle: DatasetBundle }).bundle;
  try {
    assert.equal((await put(map())).status, 200);
    await assert.rejects(fs.access(file));
    assert.deepEqual(arrowsOf(await get("map")), []);

    const drawn = map([["a", "c"], ["nested", "right"]]);
    const styled = withArrows(drawn, restyle(arrowsOf(drawn), arrowsOf(drawn)[0].id, { color: "#ffc26d", line: "dotted", thickness: 12 }));
    // A broken arrow doesn't block the save, and isn't stored.
    const sent = withArrows(styled, [...arrowsOf(styled), { ...arrowsOf(styled)[0], id: "lost", to: "gone" }]);
    assert.equal((await put(sent)).status, 200);
    assert.deepEqual(arrowsOf(await get("map")), arrowsOf(styled));

    // A broken arrow in the file doesn't stop the map from opening.
    await fs.writeFile(file, JSON.stringify(sent.arrows));
    assert.deepEqual(arrowsOf(await get("map")), arrowsOf(styled));

    const clone = await (await fetch(base + "map/clone", { method: "POST", body: "{}" })).json() as { slug: string };
    assert.deepEqual(arrowsOf(await get(clone.slug)), arrowsOf(styled));

    const refused = await put(withArrows(styled, [{ ...arrowsOf(styled)[0], thickness: 900 }]));
    assert.equal(refused.status, 400);
    assert.equal((await put(map())).status, 200);
    await assert.rejects(fs.access(file));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (before === undefined) delete process.env.KG_DATA_DIR;
    else process.env.KG_DATA_DIR = before;
    await fs.rm(root, { recursive: true, force: true });
  }
});
