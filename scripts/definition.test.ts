import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DEFINITION_DROP_CAP_CLASS } from "../src/components/Markdown.tsx";

test("only the definition drop cap is styled as uppercase", () => {
  const graph = readFileSync(new URL("../src/Graph.tsx", import.meta.url), "utf8");
  assert.match(
    graph,
    /<Markdown\s+source=\{selected\.definition\}\s+dropCap\b/,
    "Render concept definitions through Markdown with dropCap enabled",
  );
  assert.match(
    graph,
    /<Markdown\s+source=\{selectedGroup\.definition\}\s/,
    "Render group descriptions through Markdown",
  );
  assert.match(` ${DEFINITION_DROP_CAP_CLASS} `, /\sfirst-letter:uppercase\s/);
  assert.doesNotMatch(` ${DEFINITION_DROP_CAP_CLASS} `, /\s(uppercase|capitalize|lowercase)\s/);
});
