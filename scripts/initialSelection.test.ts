import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { buildGraphModel } from "../src/engine/graphModel";
import { noMoves } from "../src/engine/moves";
import type { DatasetBundle } from "../src/schema";
import { defaultPreferences, defaultSubjectState } from "../src/storage/api";

// Node cannot load the stylesheets that the map imports.
registerHooks({
  load: (url, context, next) =>
    url.endsWith(".css") ? { format: "module", source: "", shortCircuit: true } : next(url, context),
});

const read = (name: string) => JSON.parse(readFileSync(`demo/ml-llm/${name}.json`, "utf8"));
const bundle: DatasetBundle = {
  subject: read("subject"), concepts: read("concepts"), taxonomy: read("taxonomy"),
  relationships: read("relationships"), learningPath: read("learning-path"), layout: read("layout"),
};

test("a map opens with nothing selected, even when it names a default node", async () => {
  const { default: Graph } = await import("../src/Graph");
  const { ConfirmProvider } = await import("../src/components/ui/ConfirmDialog");
  const model = buildGraphModel(bundle);
  assert.ok(model.defaultConceptId);
  const html = renderToString(createElement(ConfirmProvider, null, createElement(Graph, {
    model, bundle, clipboard: null, canEdit: true, busy: false, moves: noMoves, saved: true, storageMode: "disk",
    userState: defaultSubjectState(), appearance: defaultPreferences().appearance, autoFocus: true, questionsOpen: false,
    expanded: {}, connectionView: "list",
    onCopyNode() {}, onNodeSaved() {}, onSaveBundle: async () => ({ ok: true }), onUpdateUserState() {},
    onChangeAppearance() {}, onChangeAutoFocus() {}, onChangeQuestionsOpen() {}, onChangeExpanded() {}, onChangeConnectionView() {},
  })));
  assert.match(html, /aria-pressed="false"[^>]*data-concept=/);
  assert.doesNotMatch(html, /aria-pressed="true"[^>]*data-concept=/);
  assert.match(html, /Map overview/i);
});
