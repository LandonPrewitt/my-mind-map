import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NodeFace } from "../src/NodeFace";
import { doubleClickAction } from "../src/engine/selection";

const face = (name: string, hideLabel = false) =>
  renderToStaticMarkup(
    createElement(NodeFace, {
      style: { shape: "pill", fill: "wash", border: "solid", texture: "none", icon: "network", tag: "tab" },
      meaning: "concept",
      inherited: "#44aa99",
      prefix: "test",
      font: "system",
      name,
      hideLabel,
    }),
  );
const titleLines = (markup: string) =>
  // Each word is drawn separately so that it can glide when the name wraps differently.
  [...markup.matchAll(/<text[^>]*data-entity-title[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

test("double-click renames only from the title of an editable map", () => {
  assert.equal(doubleClickAction(true, true), "rename");
  assert.equal(doubleClickAction(true, false), "open");
  assert.equal(doubleClickAction(false, true), "open");
  assert.equal(doubleClickAction(false, false), "open");
});

test("only the drawn title words of a node count as its title", () => {
  assert.deepEqual(titleLines(face("RAG")), ["RAG"]);
  assert.deepEqual(titleLines(face("Retrieval augmented generation")), ["Retrieval ", "augmented ", "generation"]);
  assert.deepEqual(titleLines(face("RAG", true)), []);

  // Nothing but the title text carries the mark: not the box, icon or CONCEPT tag.
  assert.match(face("RAG"), /CONCEPT/);
  assert.equal(face("RAG").match(/data-entity-title/g)?.length, 1);
});
