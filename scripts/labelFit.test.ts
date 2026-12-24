import assert from "node:assert/strict";
import test from "node:test";
import { fitBox, fitLabel } from "../src/engine/labelFit";
import { mutedColor } from "../src/lib/color";

const font = "system" as Parameters<typeof fitLabel>[1];
const names = ["LLM", "Training", "Next-Token Prediction", "Quantized Low-Rank Adaptation of Models", "Supercalifragilisticexpialidocious"];
// Without a browser to measure text, the app assumes this average letter width.
const width = (line: { text: string; size: number }) => line.text.length * 0.56 * line.size;
const smallest = (lines: { size: number }[]) => Math.min(...lines.map((line) => line.size));

test("names never shrink and stay inside the node while zooming out", () => {
  for (const name of names) {
    let last = 0;
    for (const zoom of [2, 1, 0.8, 0.6, 0.4, 0.25, 0.15, 0.05]) {
      const lines = fitLabel(name, font, zoom);
      assert.equal(lines.map((line) => line.text).join(" "), name);
      assert.ok(smallest(lines) >= last - 1e-6, `${name} shrank at ${zoom}`);
      last = smallest(lines);
      for (const line of lines) assert.ok(width(line) <= 195, `${name} is too wide at ${zoom}`);
      const top = lines[0].y - lines[0].size / 2;
      const bottom = lines.at(-1)!.y + lines.at(-1)!.size / 2;
      assert.ok(bottom - top <= 64, `${name} is too tall at ${zoom}`);
    }
  }
});

test("names keep their usual size up close and grow when zoomed out", () => {
  assert.deepEqual(fitLabel("Training", font, 1), fitLabel("Training", font, 3));
  assert.equal(fitLabel("Training", font, 1)[0].size, 19);
  assert.ok(fitLabel("Training", font, 0.3)[0].size > 35);
  assert.ok(smallest(fitLabel("Next-Token Prediction", font, 0.3)) > 1.4 * smallest(fitLabel("Next-Token Prediction", font, 1)));
});

test("names grow evenly with the zoom instead of in steps", () => {
  for (const name of names) {
    let last = Math.max(...fitLabel(name, font, 1.2).map((line) => line.size));
    for (let zoom = 1.2; zoom > 0.1; zoom *= 0.99) {
      const size = Math.max(...fitLabel(name, font, zoom).map((line) => line.size));
      assert.ok(size / last < 1.03, `${name} jumps at ${zoom}`);
      last = size;
    }
  }
});

test("a name written across a box fits inside it", () => {
  const lines = fitBox("Data Preparation and Cleaning", font, 600, 300, 200);
  for (const line of lines) assert.ok(width(line) <= 600.001);
  assert.ok(lines.length * lines[0].size <= 300);
});

test("dimmed colors lose most of their color but keep their brightness", () => {
  assert.equal(mutedColor("#808080"), "#808080");
  const [r, g, b] = mutedColor("#ff0000").match(/\w\w/g)!.map((part) => parseInt(part, 16));
  assert.ok(r > g && g === b && r - g <= 64);
  assert.equal(mutedColor("var(--line)"), "var(--line)");
});
