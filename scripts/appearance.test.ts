import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PreferencesSchema } from "../src/schema/user-state";
import { choices, defaults, mapFontIds } from "../src/schema/appearance";
import { mapFonts } from "../src/mapFonts";
import {
  borderStroke,
  Decoration,
  dimmedOpacity,
  edgeOpacity,
  outline,
  MeaningIcon,
  NodeFace,
  nodeOpacity,
  contrast,
  highlightNode,
} from "../src/NodeFace";
import { litContainers } from "../src/engine/spatial";
import { AppearanceSettings, SettingsContent } from "../src/AppearanceSettings";

test("focus views suppress automatic neighbor outlines but keep path highlights", () => {
  assert.equal(highlightNode(true, true, false), false);
  assert.equal(highlightNode(true, true, true), true);
  assert.equal(highlightNode(false, true, false), true);
  assert.equal(highlightNode(false, false, false), false);
});

test("dimming dulls unrelated nodes and edges while keeping selected and connected items bright", () => {
  const base = {
    outside: false,
    pathMode: false,
    isOnPath: false,
    hasTag: false,
    questionHighlight: false,
    isQuestionNode: false,
    hasActive: true,
    current: false,
    isNeighbor: false,
  };
  assert.equal(nodeOpacity(base), dimmedOpacity.node);
  assert.equal(nodeOpacity({ ...base, current: true }), 1);
  assert.equal(nodeOpacity({ ...base, isNeighbor: true }), 1);
  assert.equal(nodeOpacity({ ...base, hasActive: false }), 1);
  assert.equal(nodeOpacity({ ...base, current: true, outside: true }), dimmedOpacity.node);
  assert.equal(nodeOpacity({ ...base, pathMode: true }), dimmedOpacity.pathNode);
  assert.equal(nodeOpacity({ ...base, pathMode: true, isOnPath: true }), 1);
  assert.equal(nodeOpacity({ ...base, questionHighlight: true }), dimmedOpacity.node);
  assert.equal(nodeOpacity({ ...base, questionHighlight: true, isQuestionNode: true }), 1);

  assert.equal(edgeOpacity({ pathMode: false, tagOnly: false, lit: true, hasHighlight: true, sameGroup: true }), 0.9);
  assert.equal(edgeOpacity({ pathMode: false, tagOnly: false, lit: false, hasHighlight: true, sameGroup: true }), dimmedOpacity.edgeSameGroup);
  assert.equal(edgeOpacity({ pathMode: false, tagOnly: false, lit: false, hasHighlight: true, sameGroup: false }), dimmedOpacity.edgeCrossGroup);
  assert.equal(edgeOpacity({ pathMode: false, tagOnly: false, lit: false, hasHighlight: false, sameGroup: true }), 0.29);
  assert.equal(edgeOpacity({ pathMode: false, tagOnly: false, lit: false, hasHighlight: false, sameGroup: false }), 0.13);

  // Hidden mode (unconnected pair creation) hides all edges regardless of highlight state.
  assert.equal(edgeOpacity({ hidden: true, pathMode: false, tagOnly: false, lit: true, hasHighlight: true, sameGroup: true }), 0);
  assert.equal(edgeOpacity({ hidden: true, pathMode: false, tagOnly: false, lit: false, hasHighlight: true, sameGroup: false }), 0);
  assert.equal(edgeOpacity({ hidden: true, pathMode: false, tagOnly: false, lit: false, hasHighlight: false, sameGroup: true }), 0);
  assert.equal(edgeOpacity({ hidden: false, pathMode: false, tagOnly: false, lit: true, hasHighlight: true, sameGroup: true }), 0.9);
});

test("litContainers keeps ancestors and selected subtrees undimmed without lighting sibling groups", () => {
  const groups = [
    {
      id: "arch",
      name: "Model architecture",
      subgroups: [
        {
          id: "attn",
          name: "Attention mechanics",
          subgroups: [
            { id: "match", name: "Matching & content" },
            { id: "rules", name: "Rules & variants" },
          ],
        },
        { id: "blocks", name: "Transformer blocks" },
      ],
    },
    { id: "eff", name: "Efficiency", subgroups: [{ id: "comp", name: "Compression" }] },
  ];
  assert.deepEqual([...litContainers(groups, ["match"])].sort(), ["arch", "attn", "match"]);
  assert.deepEqual(
    [...litContainers(groups, [], "attn")].sort(),
    ["arch", "attn", "match", "rules"],
  );
});

test("legacy preferences inherit paired icons and textures without overriding group colors", () => {
  const prefs = PreferencesSchema.parse({ theme: "dark", mapAutoFocus: false });
  assert.equal(prefs.theme, "dark");
  assert.equal(prefs.mapAutoFocus, false);
  assert.equal(prefs.appearance.concept.icon, "network");
  assert.equal(prefs.appearance.concept.texture, "contours");
  assert.equal(prefs.appearance.thing.icon, "cube");
  assert.equal(prefs.appearance.thing.texture, "grid");
  assert.equal(prefs.appearance.thing.color, undefined);
  assert.equal(prefs.appearance.showGrid, true);
  assert.equal(prefs.appearance.font, "system");
});

test("saved map fonts load, and a missing or unknown one only resets the font", () => {
  const { font: _, ...saved } = { ...defaults, showGrid: false };
  const load = (appearance: object) =>
    PreferencesSchema.parse(JSON.parse(JSON.stringify({ appearance }))).appearance;
  for (const font of mapFontIds)
    assert.deepEqual(load({ ...saved, font }), { ...saved, font });
  assert.deepEqual(load(saved), { ...saved, font: "system" });
  for (const font of ["comic-sans", 7, null])
    assert.deepEqual(load({ ...saved, font }), { ...saved, font: "system" });
});

test("independent appearance settings survive serialization", () => {
  const appearance = {
    concept: {
      icon: "none",
      texture: "dots",
      shape: "clipped",
      border: "double",
      fill: "solid",
      color: "#125175",
      tag: "tab",
    },
    thing: { ...defaults.thing, texture: "none" },
    showGrid: false,
    font: "kalam",
  };
  assert.deepEqual(
    PreferencesSchema.parse(JSON.parse(JSON.stringify({ appearance })))
      .appearance,
    appearance,
  );
  // Existing saved appearance without showGrid defaults to showing the grid.
  const { showGrid: _, ...legacyAppearance } = appearance;
  assert.equal(
    PreferencesSchema.parse({ appearance: legacyAppearance }).appearance.showGrid,
    true,
  );
  assert.deepEqual(
    PreferencesSchema.parse({
      appearance: {
        ...appearance,
        concept: { ...appearance.concept, color: "invalid" },
      },
    }).appearance,
    defaults,
  );
});

test("every icon and texture combination keeps the label centered", () => {
  for (const icon of choices.icon)
    for (const texture of choices.texture) {
      const html = renderToStaticMarkup(
        createElement(NodeFace, {
          style: { ...defaults.concept, icon, texture },
          name: "RLHF",
          font: "system",
          meaning: "concept",
          prefix: "demo",
          inherited: "#abcdef",
        }),
      );
      assert.match(
        html,
        /<text[^>]*dominant-baseline="central"[^>]*transform="translate\(-21\.28 0\.00\) scale\(0\.95/,
      );
      assert.equal(
        html.includes("url(#demo0" + texture + ")"),
        texture !== "none",
      );
      assert.equal(html.includes('fill="#abcdef"'), true);
      assert.equal(html.includes("M-14 7"), icon === "network");
    }
});
test("solid fills use contrasting ink", () => {
  assert.equal(contrast("#111138"), "#fff");
  assert.equal(contrast("#ffdd77"), "#000");
});

test("inspector icons label the concept network and thing cube", () => {
  const concept = renderToStaticMarkup(createElement(MeaningIcon, { meaning: "concept" }));
  const thing = renderToStaticMarkup(createElement(MeaningIcon, { meaning: "thing" }));
  assert.match(concept, /aria-label="Concept"/);
  assert.match(concept, /<circle/);
  assert.match(thing, /aria-label="Thing"/);
  assert.match(thing, /M0 -17L15 -8/);
});

test("groups use the same border modes as single nodes at every nesting radius", () => {
  for (const groupRadius of [64, 21, 16, 8]) {
    for (const border of choices.border) {
      const style = { ...defaults.thing, border, shape: "clipped" as const };
      const svg = renderToStaticMarkup(createElement(Decoration, {
        style, meaning: "thing", prefix: "map", ink: "black",
        x: -150, y: -100, width: 300, groupRadius,
      }));
      assert.equal(svg.includes(outline(290, 190, groupRadius - 5, style.shape)), border === "double");
      assert.deepEqual(borderStroke(border, "blue"), {
        stroke: border === "none" ? "transparent" : "blue",
        strokeDasharray: border === "dashed" ? "7 4" : undefined,
      });
    }
  }
  assert.equal(borderStroke("none", "blue", "mint").stroke, "mint");
});

test("settings trigger uses ghost styling for the map toolbar", () => {
  const html = renderToStaticMarkup(
    createElement(AppearanceSettings, { value: defaults, onSave: () => {} }),
  );
  assert.match(html, /aria-label="Settings"/);
  assert.match(html, /data-variant="ghost"/);
});

test("settings dialog organizes Nodes and Canvas sections with updated meaning labels and custom grid switch", () => {
  const noop = () => {};
  const nodesHtml = renderToStaticMarkup(
    createElement(SettingsContent, {
      draft: defaults,
      onChange: noop,
      onReset: noop,
      onCancel: noop,
      onSave: noop,
      initialSection: "nodes",
    }),
  );
  assert.match(nodesHtml, /role="tablist"/);
  assert.match(nodesHtml, />Nodes</);
  assert.match(nodesHtml, />Canvas</);
  assert.match(nodesHtml, />Concepts</);
  assert.match(nodesHtml, />Things</);
  assert.match(nodesHtml, /aria-label="Concepts preview"/);
  assert.match(nodesHtml, /aria-label="Things preview"/);
  assert.equal(nodesHtml.includes("<select"), false);

  const canvasOnHtml = renderToStaticMarkup(
    createElement(SettingsContent, {
      draft: defaults,
      onChange: noop,
      onReset: noop,
      onCancel: noop,
      onSave: noop,
      initialSection: "canvas",
    }),
  );
  assert.match(canvasOnHtml, /role="switch"/);
  assert.match(canvasOnHtml, /aria-checked="true"/);
  assert.match(canvasOnHtml, /Dots &amp; grid/);
  assert.match(canvasOnHtml, /transition-opacity[^"]* opacity-100/);
  assert.match(canvasOnHtml, /role="combobox"/);
  assert.equal(canvasOnHtml.includes("<select"), false);
  assert.ok(canvasOnHtml.includes(`>${mapFonts.system.label}</span>`));
  assert.equal(canvasOnHtml.includes('type="checkbox"'), false);

  const canvasOffHtml = renderToStaticMarkup(
    createElement(SettingsContent, {
      draft: { ...defaults, showGrid: false },
      onChange: noop,
      onReset: noop,
      onCancel: noop,
      onSave: noop,
      initialSection: "canvas",
    }),
  );
  assert.match(canvasOffHtml, /aria-checked="false"/);
  assert.match(canvasOffHtml, /transition-opacity[^"]* opacity-0"/);
});
