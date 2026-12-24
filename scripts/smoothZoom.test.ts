import assert from "node:assert/strict";
import test from "node:test";
import { easeZoom } from "../src/engine/smoothZoom";

function run(from: number, target: number, frame = 1 / 60) {
  const zooms = [from];
  let state = { k: from, speed: 0, done: false };
  while (!state.done) {
    state = easeZoom(state.k, target, state.speed, frame);
    zooms.push(state.k);
    assert.ok(zooms.length < 1000, "never settles");
  }
  return zooms;
}
const fastest = (zooms: number[]) => Math.max(...zooms.slice(1).map((k, i) => Math.abs(Math.log(k / zooms[i]))));

test("zoom starts gently, never overshoots and lands exactly on the target", () => {
  for (const [from, target] of [[1, 1.17], [1, 0.5]]) {
    const zooms = run(from, target);
    assert.equal(zooms.at(-1), target);
    for (let i = 1; i < zooms.length; i++) assert.ok((zooms[i] - zooms[i - 1]) * (target - from) >= 0);
    assert.ok(Math.abs(Math.log(zooms[1] / from)) < fastest(zooms));
    assert.ok(zooms.length / 60 < 1);
  }
});

test("more scrolling zooms faster", () => {
  assert.ok(fastest(run(1, Math.exp(0.8))) > 4 * fastest(run(1, Math.exp(0.16))));
});

test("the motion is the same at any frame rate", () => {
  const at = (frame: number) => run(1, 2, frame)[Math.round(0.1 / frame)];
  assert.ok(Math.abs(at(1 / 60) - at(1 / 240)) < 1e-9);
});
