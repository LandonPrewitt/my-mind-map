import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { settleLayer, stretchLayer } from "../src/useCamera";

const hints = (style: { willChange: string }) => style.willChange.split(", ");

test("the map is only stretched as a picture while it moves, so descriptions are sharp at rest", () => {
  const style = { transform: "", willChange: "" };
  settleLayer(style);
  assert.ok(!hints(style).includes("transform"));
  const resting = hints(style);

  stretchLayer(style, "translate(4px, 8px) scale(1.5)");
  assert.equal(style.transform, "translate(4px, 8px) scale(1.5)");
  assert.ok(hints(style).includes("transform"));
  // A hint kept from rest keeps the map on its own layer, so starting to move draws nothing again.
  assert.ok(resting.every((hint) => hint && hints(style).includes(hint)));

  settleLayer(style);
  assert.equal(style.transform, "");
  assert.ok(!hints(style).includes("transform"));
});

test("nothing else on the map asks the browser to keep stretched pictures", () => {
  for (const file of ["Graph.tsx", "InlineNodeDescription.tsx", "graph.css"]) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /willChange:\s*"[^"]*transform|will-change:[^;]*transform|will-change-transform/, file);
  }
});
