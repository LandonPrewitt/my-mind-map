import assert from "node:assert/strict";
import test from "node:test";
import { copyNode, pasteNode } from "../src/engine/clipboard";
import { buildGraphModel } from "../src/engine/graphModel";
import { uniqueGroupColors, withUniqueGroupColors } from "../src/engine/groupColors";
import { addGroupToBundle } from "../src/engine/mutations";
import type { DatasetBundle, Group } from "../src/schema";

function bundle(groups: Group[]): DatasetBundle {
  return {
    subject: { schemaVersion: 1, slug: "map", title: "Map", scope: "Test", learningGoals: ["Try"], groups },
    concepts: { concepts: [] },
    relationships: { relationships: [] },
    taxonomy: { categories: [] },
  } as unknown as DatasetBundle;
}

const group = (id: string, color?: string) => ({ id, name: id, color }) as Group;
const colorsOf = (b: DatasetBundle) => b.subject.groups.map(g => g.color!);
const assertUnique = (colors: string[]) => assert.equal(new Set(colors).size, colors.length, colors.join(" "));

test("a group without a color never repeats another group's saved color", () => {
  // The reported map: Training had no saved color and fell back to the one Organizations uses.
  const source = bundle([
    group("people", "#de9cff"), group("labs", "#ffc26d"), group("organizations", "#91a6ff"), group("training"),
  ]);
  const model = buildGraphModel(source);
  assert.equal(model.entityById.get("organizations")!.color, "#91a6ff");
  assert.notEqual(model.entityById.get("training")!.color, "#91a6ff");
  const saved = withUniqueGroupColors(source);
  assertUnique(colorsOf(saved));
  assert.equal(saved.subject.groups[3].color, model.entityById.get("training")!.color);
  assert.equal(withUniqueGroupColors(saved), saved);
});

test("repeated saved colors keep the first holder, ignoring letter case", () => {
  const colors = uniqueGroupColors([group("a", "#91a6ff"), group("b", "#91A6FF")]);
  assert.equal(colors.get("a"), "#91a6ff");
  assert.notEqual(colors.get("b")!.toLowerCase(), "#91a6ff");
});

test("adding a group after deleting an earlier one picks an unused color", () => {
  const two = bundle([group("b", "#de9cff"), group("c", "#ffc26d")]);
  assertUnique(colorsOf(addGroupToBundle(two, "New").bundle));
});

test("colors stay unique well past the palette size", () => {
  let b = bundle([]);
  for (let i = 0; i < 40; i++) b = addGroupToBundle(b, `Group ${i}`).bundle;
  assertUnique(colorsOf(b));
  for (const color of colorsOf(b)) assert.match(color, /^#[0-9a-f]{6}$/);
});

test("a pasted copy of a group gets its own color", () => {
  const source = { ...bundle([group("a", "#54c8ed")]),
    layout: { mode: "manual", positions: { a: { x: 0, y: 0 } } } } as DatasetBundle;
  const model = buildGraphModel(source);
  const pasted = pasteNode(source, model, copyNode(source, model, "a"), { x: 2000, y: 400 }).bundle;
  const colors = [...buildGraphModel(pasted).groups].map(g => g.color);
  assert.equal(colors.length, 2);
  assertUnique(colors);
});
