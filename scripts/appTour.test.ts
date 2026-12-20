import { defaultPreferences } from "../src/storage/api";
import { PreferencesSchema } from "../src/schema";
﻿import assert from "node:assert/strict";
import { afterQuestionSave, rememberTourShown, shouldShowTour, steps, tourHint } from "../src/appTour";

assert.deepEqual(steps.map(step => step.scene), [
  "map", "node", "properties", "sources", "ask", "answer", "pieces", "link",
  "together", "define", "direction", "navigate", "path", "visual",
]);
assert.deepEqual(steps.filter(step => step.questions).map(step => step.scene),
  ["ask", "answer", "pieces", "link", "together", "define"]);

// Advancing without opening the editor should teach a new idea at a new target.
const nodeSteps = steps.filter(step => step.scene === "properties" || step.scene === "sources");
for (const editorOpen of [false, true]) {
  const tips = nodeSteps.map(step => {
    const target = step.targets?.find(name => ["structure", "meaning"].includes(name) === editorOpen);
    assert.ok(target);
    return { target, ...(tourHint(step.scene, target) ?? step) };
  });
  assert.notEqual(tips[0].target, tips[1].target);
  assert.notEqual(tips[0].title, tips[1].title);
  assert.notEqual(tips[0].text, tips[1].text);
}

const ask = steps.findIndex(step => step.scene === "ask");
const open = [{ id: "earth" }];
const answered = [{ id: "earth", answer: "Gravity" }];
assert.equal(afterQuestionSave(ask, [], open), ask + 1);
assert.equal(afterQuestionSave(ask, open, open), ask);
assert.equal(afterQuestionSave(ask + 1, open, answered), ask + 2);
assert.equal(afterQuestionSave(ask + 1, answered, answered), ask + 1);
assert.equal(afterQuestionSave(ask + 1, open, [{ id: "earth", answer: " " }]), ask + 1);
assert.equal(afterQuestionSave(-1, open, answered), -1);

const link = steps.findIndex(step => step.scene === "link");
assert.equal(afterQuestionSave(link, answered, answered), link);
assert.equal(afterQuestionSave(link, answered, [{ ...answered[0], relationshipIds: ["orbits"] }]), link + 1);

const definition = steps.find(step => step.scene === "define")!;
assert.deepEqual(definition.targets?.slice(0, 2), ["save-definitions", "definition"]);
assert.match(tourHint("define", "node-chip")!.text, /already have definitions/);
assert.match(tourHint("define", "new-question")!.text, /write down/);
assert.equal(tourHint("define", "definition"), undefined);
assert.match(tourHint("link", "extract-link")!.text, /Choose Link/);

const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
try {
  const entries = new Map([["theme", "dark"]]);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    },
  });
  assert.equal(defaultPreferences().tourSeen, false);
  assert.equal(PreferencesSchema.parse({ theme: "dark" }).tourSeen, undefined);
  assert.equal(PreferencesSchema.parse({ tourSeen: true }).tourSeen, true);
  assert.equal(shouldShowTour(true), false);
  assert.equal(shouldShowTour(false), true);
  rememberTourShown();
  // Closing the page before Skip or Finish must still count as the first visit.
  assert.equal(shouldShowTour(false), false);
  entries.set("my-mind-map:app-tour:v1", "dismissed");
  assert.equal(shouldShowTour(false), false);
  assert.equal(entries.get("theme"), "dark");

  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() { throw new Error("Browser storage unavailable"); },
  });
  assert.equal(shouldShowTour(false), true);
  assert.equal(shouldShowTour(true), false);
  assert.doesNotThrow(rememberTourShown);
} finally {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else Reflect.deleteProperty(globalThis, "localStorage");
}
