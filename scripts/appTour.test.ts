import assert from "node:assert/strict";
import { afterQuestionSave, dismissTour, shouldShowTour, steps } from "../src/appTour";

assert.deepEqual(steps.map(step => step.scene), [
  "map", "node", "properties", "sources", "ask", "answer", "pieces", "link",
  "together", "define", "direction", "navigate", "path", "visual",
]);
assert.deepEqual(steps.filter(step => step.questions).map(step => step.scene),
  ["ask", "answer", "pieces", "link", "together", "define"]);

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
  assert.equal(shouldShowTour(), true);
  dismissTour();
  assert.equal(shouldShowTour(), false);
  assert.equal(entries.get("theme"), "dark");

  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() { throw new Error("Browser storage unavailable"); },
  });
  assert.equal(shouldShowTour(), true);
  assert.doesNotThrow(dismissTour);
} finally {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else Reflect.deleteProperty(globalThis, "localStorage");
}
