import assert from "node:assert/strict";
import test from "node:test";
import { createScrollDetector } from "../src/engine/wheelInput";

const event = (timeStamp: number, deltaY: number, wheelDeltaY: number, deltaX = 0, deltaMode = 0) =>
  ({ timeStamp, deltaY, wheelDeltaY, deltaX, deltaMode });

test("a mouse wheel zooms, whatever its step size", () => {
  for (const e of [
    event(0, 100, -120), event(0, -100, 120), event(0, 66.67, -120), // Windows, and with browser zoom
    event(0, 12.5, -15), // fine-grained wheels
    event(0, 4, -120), // macOS
    event(0, 3, -120, 0, 1), event(0, 1, 0, 0, 1), // Firefox, in lines
  ]) assert.equal(createScrollDetector()(e), "wheel");
});

test("two-finger scrolling moves the map, even once it speeds up", () => {
  const detect = createScrollDetector();
  for (const [i, delta] of [1, 6, 40, 120, 100, 3].entries()) {
    assert.equal(detect(event(i * 16, delta, -delta)), "trackpad");
  }
  assert.equal(detect(event(1000, 100, -120)), "wheel");
});

test("sideways scrolling moves the map", () => {
  assert.equal(createScrollDetector()(event(0, 0, 0, 100)), "trackpad");
});
