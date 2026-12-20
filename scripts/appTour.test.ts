import assert from "node:assert/strict";
import { dismissTour, shouldShowTour } from "../src/appTour";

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
