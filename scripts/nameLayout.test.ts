import assert from "node:assert/strict";
import test from "node:test";
import { blendWord, placeWords, splitWords } from "../src/engine/nameLayout";

const line = (text: string, y = 0, size = 10) => ({ text, y, size });

test("a name has the same words however it wraps", () => {
  const name = "Next-Token  Prediction Loss";
  const one = placeWords({ lines: [line("Next-Token Prediction Loss")], weight: 600 }, "system");
  const two = placeWords({ lines: [line("Next-Token", -6), line("Prediction Loss", 6)], weight: 600 }, "system");
  assert.equal(splitWords(name).length, 3);
  assert.equal(one.length, 3);
  assert.equal(two.length, 3);
  assert.equal(two[1].y, 6);
  assert.ok(one[1].x > one[0].x && one[2].x > one[1].x);
});

test("centered and left-aligned names start at the right point", () => {
  const [centered] = placeWords({ lines: [line("abcd")], weight: 600 }, "system");
  assert.ok(Math.abs(centered.x + (4 * 0.56 * 10) / 2) < 1e-9);
  const [left] = placeWords({ lines: [line("abcd")], x: 7, y: 3, align: "start", weight: 600 }, "system");
  assert.deepEqual(left, { x: 7, y: 3, size: 10 });
});

test("a gliding word starts and ends exactly in place", () => {
  const from = { x: 0, y: 0, size: 10 }, to = { x: 20, y: 10, size: 40 };
  assert.deepEqual(blendWord(from, to, 0), from);
  assert.deepEqual(blendWord(from, to, 1), to);
  assert.deepEqual(blendWord(from, to, 0.5), { x: 10, y: 5, size: 20 });
});
