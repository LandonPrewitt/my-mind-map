import assert from "node:assert/strict";
import test from "node:test";
import {
  applyDefinitionFontSize,
  clampDefinitionFontSize,
  DEFAULT_DEFINITION_FONT_SIZE,
  DEFINITION_FONT_SIZE_CSS_VAR,
  DEFINITION_FONT_SIZE_STEP,
  DEFINITION_FONT_SIZE_STORAGE_KEY,
  getDefinitionFontSize,
  MAX_DEFINITION_FONT_SIZE,
  MIN_DEFINITION_FONT_SIZE,
  readDefinitionFontSize,
  setDefinitionFontSize,
  stepDefinitionFontSize,
  subscribeDefinitionFontSize,
  writeDefinitionFontSize,
  type FontSizeStorage,
} from "../src/engine/definitionFontSize";

function memoryStorage(
  initial: Record<string, string> = {},
): FontSizeStorage & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, value);
    },
  };
}

test("clampDefinitionFontSize snaps and clamps values into [min, max]", () => {
  assert.equal(clampDefinitionFontSize(DEFAULT_DEFINITION_FONT_SIZE), DEFAULT_DEFINITION_FONT_SIZE);
  assert.equal(clampDefinitionFontSize(MIN_DEFINITION_FONT_SIZE - 5), MIN_DEFINITION_FONT_SIZE);
  assert.equal(clampDefinitionFontSize(MAX_DEFINITION_FONT_SIZE + 10), MAX_DEFINITION_FONT_SIZE);
  assert.equal(clampDefinitionFontSize(13.4), 13);
  assert.equal(clampDefinitionFontSize(13.6), 14);
  assert.equal(clampDefinitionFontSize(Number.NaN), DEFAULT_DEFINITION_FONT_SIZE);
  assert.equal(clampDefinitionFontSize(Number.POSITIVE_INFINITY), DEFAULT_DEFINITION_FONT_SIZE);
  assert.equal(clampDefinitionFontSize(Number.NEGATIVE_INFINITY), DEFAULT_DEFINITION_FONT_SIZE);
});

test("stepDefinitionFontSize increments and decrements within bounds", () => {
  assert.equal(
    stepDefinitionFontSize(DEFAULT_DEFINITION_FONT_SIZE, 1),
    DEFAULT_DEFINITION_FONT_SIZE + DEFINITION_FONT_SIZE_STEP,
  );
  assert.equal(
    stepDefinitionFontSize(DEFAULT_DEFINITION_FONT_SIZE, -1),
    DEFAULT_DEFINITION_FONT_SIZE - DEFINITION_FONT_SIZE_STEP,
  );
  assert.equal(stepDefinitionFontSize(MIN_DEFINITION_FONT_SIZE, -1), MIN_DEFINITION_FONT_SIZE);
  assert.equal(stepDefinitionFontSize(MAX_DEFINITION_FONT_SIZE, 1), MAX_DEFINITION_FONT_SIZE);
  assert.equal(stepDefinitionFontSize(14, 0), 14);
  assert.equal(stepDefinitionFontSize(14, Number.NaN), 14);
});

test("readDefinitionFontSize falls back to default when unset, invalid, or storage throws", () => {
  assert.equal(readDefinitionFontSize(undefined), DEFAULT_DEFINITION_FONT_SIZE);
  assert.equal(readDefinitionFontSize(memoryStorage()), DEFAULT_DEFINITION_FONT_SIZE);
  assert.equal(
    readDefinitionFontSize(memoryStorage({ [DEFINITION_FONT_SIZE_STORAGE_KEY]: "" })),
    DEFAULT_DEFINITION_FONT_SIZE,
  );
  assert.equal(
    readDefinitionFontSize(memoryStorage({ [DEFINITION_FONT_SIZE_STORAGE_KEY]: "not-a-number" })),
    DEFAULT_DEFINITION_FONT_SIZE,
  );
  assert.equal(
    readDefinitionFontSize(memoryStorage({ [DEFINITION_FONT_SIZE_STORAGE_KEY]: "99" })),
    MAX_DEFINITION_FONT_SIZE,
  );
  assert.equal(
    readDefinitionFontSize(memoryStorage({ [DEFINITION_FONT_SIZE_STORAGE_KEY]: "4" })),
    MIN_DEFINITION_FONT_SIZE,
  );

  const broken: FontSizeStorage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  assert.equal(readDefinitionFontSize(broken), DEFAULT_DEFINITION_FONT_SIZE);
  assert.doesNotThrow(() => writeDefinitionFontSize(15, broken));
});

test("writeDefinitionFontSize persists clamped values and readDefinitionFontSize restores them", () => {
  const storage = memoryStorage();
  assert.equal(writeDefinitionFontSize(15, storage), 15);
  assert.equal(storage.data.get(DEFINITION_FONT_SIZE_STORAGE_KEY), "15");
  assert.equal(readDefinitionFontSize(storage), 15);

  assert.equal(writeDefinitionFontSize(999, storage), MAX_DEFINITION_FONT_SIZE);
  assert.equal(storage.data.get(DEFINITION_FONT_SIZE_STORAGE_KEY), String(MAX_DEFINITION_FONT_SIZE));
  assert.equal(readDefinitionFontSize(storage), MAX_DEFINITION_FONT_SIZE);
});

test("applyDefinitionFontSize sets the CSS custom property on the root element", () => {
  const props = new Map<string, string>();
  const fakeRoot = {
    style: {
      setProperty(name: string, value: string) {
        props.set(name, value);
      },
    },
  };
  applyDefinitionFontSize(14, fakeRoot);
  assert.equal(props.get(DEFINITION_FONT_SIZE_CSS_VAR), "14px");

  applyDefinitionFontSize(2, fakeRoot);
  assert.equal(props.get(DEFINITION_FONT_SIZE_CSS_VAR), `${MIN_DEFINITION_FONT_SIZE}px`);

  assert.doesNotThrow(() => applyDefinitionFontSize(13, null));
});

test("shared store updates listeners only when the clamped font size changes", () => {
  let notifications = 0;
  const unsubscribe = subscribeDefinitionFontSize(() => {
    notifications += 1;
  });

  try {
    setDefinitionFontSize(DEFAULT_DEFINITION_FONT_SIZE);
    const baseline = notifications;

    assert.equal(setDefinitionFontSize(15), 15);
    assert.equal(getDefinitionFontSize(), 15);
    assert.equal(notifications, baseline + 1);

    // Setting the same size again does not trigger a redundant notification.
    assert.equal(setDefinitionFontSize(15), 15);
    assert.equal(notifications, baseline + 1);

    // Resetting back notifies once.
    assert.equal(setDefinitionFontSize(DEFAULT_DEFINITION_FONT_SIZE), DEFAULT_DEFINITION_FONT_SIZE);
    assert.equal(notifications, baseline + 2);
  } finally {
    unsubscribe();
  }
});
