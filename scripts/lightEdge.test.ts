import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PALETTE } from "../src/engine/groupColors";
import { contrastRatio, LIGHT_MAP_BACKGROUND, lightEdge } from "../src/lib/color";

test("every group color and ungrouped white gets a clearly visible light-mode border", () => {
  const edges = [...DEFAULT_PALETTE, "#ffffff"].map(lightEdge);
  for (const edge of edges) {
    assert.match(edge, /^#[0-9a-f]{6}$/);
    assert.ok(contrastRatio(edge, LIGHT_MAP_BACKGROUND) >= 4.5, edge);
  }
  assert.equal(new Set(edges).size, edges.length);
});

test("colors that already stand out in light mode are left alone", () => {
  assert.equal(lightEdge("#125175"), "#125175");
});
