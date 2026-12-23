import assert from "node:assert/strict";
import test from "node:test";
import {
  AUTO_SAVE_DEBOUNCE_MS,
  classifyAutoSaveDelay,
  createAutoSaveScheduler,
  normalizeConceptDraft,
  normalizeGroupDraft,
  serializeEntityDraft,
  validateAutoSaveDraft,
  type AutoSaveStatus,
  type ConceptDraftInput,
  type NormalizedEntityDraft,
} from "../src/engine/autoSave";

function baseConceptInput(overrides: Partial<ConceptDraftInput> = {}): ConceptDraftInput {
  return {
    kind: "concept",
    meaning: "concept",
    name: "Attention",
    aliases: "Self-attention, Scaled dot-product",
    groupId: "transformers",
    newGroupName: "",
    newGroupMeaning: "concept",
    definition: "Computes weighted combinations of values.",
    questionPrompt: "What does attention weight?",
    questionAnswer: "Value vectors using query-key similarity.",
    sources: [{ url: "https://example.com/attention" }],
    attachments: [],
    visuals: ["kv-cache"],
    parentTags: "neural-networks, transformers",
    ...overrides,
  };
}

function flushMicrotasks() {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

function createFakeTimers() {
  let nextId = 1;
  const timers = new Map<number, { fn: () => void; ms: number }>();
  return {
    setTimer(fn: () => void, ms: number) {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer(handle: unknown) {
      timers.delete(handle as number);
    },
    pendingCount() {
      return timers.size;
    },
    pendingDelays() {
      return [...timers.values()].map((t) => t.ms);
    },
    runAll() {
      const entries = [...timers.entries()];
      timers.clear();
      for (const [, entry] of entries) {
        entry.fn();
      }
    },
  };
}

test("normalizeConceptDraft ignores inconsequential whitespace and partial study questions", () => {
  const a = normalizeConceptDraft(baseConceptInput());
  const b = normalizeConceptDraft(
    baseConceptInput({
      name: "  Attention  ",
      aliases: "Self-attention,  Scaled dot-product , ",
      definition: "  Computes weighted combinations of values.\n ",
      parentTags: "neural-networks,   transformers",
    }),
  );
  assert.equal(serializeEntityDraft(a), serializeEntityDraft(b));

  const partialA = normalizeConceptDraft(baseConceptInput({ questionPrompt: "Only prompt", questionAnswer: "" }));
  const partialB = normalizeConceptDraft(baseConceptInput({ questionPrompt: "", questionAnswer: "" }));
  assert.equal(serializeEntityDraft(partialA), serializeEntityDraft(partialB));
});

test("normalizeGroupDraft produces stable signatures", () => {
  const a = normalizeGroupDraft({
    kind: "group",
    meaning: "thing",
    name: "OpenAI",
    aliases: "OAI",
    definition: "Research lab",
    questionPrompt: "",
    questionAnswer: "",
    sources: [],
    attachments: [],
    visuals: [],
    parentTags: "",
  });
  const b = normalizeGroupDraft({
    kind: "group",
    meaning: "thing",
    name: "  OpenAI ",
    aliases: "OAI, ",
    definition: "Research lab  ",
    questionPrompt: "Unfinished",
    questionAnswer: "  ",
    sources: [],
    attachments: [],
    visuals: [],
    parentTags: " ",
  });
  assert.equal(serializeEntityDraft(a), serializeEntityDraft(b));
});

test("validateAutoSaveDraft gates empty names, empty new parent group names, and active uploads", () => {
  assert.deepEqual(validateAutoSaveDraft({ name: "Attention", uploadingCount: 0 }), { valid: true });
  assert.deepEqual(validateAutoSaveDraft({ name: "   ", uploadingCount: 0 }), {
    valid: false,
    reason: "name-required",
  });
  assert.deepEqual(
    validateAutoSaveDraft({
      name: "Attention",
      isNewParentGroup: true,
      newGroupName: "  ",
      uploadingCount: 0,
    }),
    { valid: false, reason: "new-group-name-required" },
  );
  assert.deepEqual(
    validateAutoSaveDraft({
      name: "Attention",
      isNewParentGroup: true,
      newGroupName: "New Group",
      uploadingCount: 0,
    }),
    { valid: true },
  );
  assert.deepEqual(validateAutoSaveDraft({ name: "Attention", uploadingCount: 1 }), {
    valid: false,
    reason: "uploading",
  });
});

test("classifyAutoSaveDelay returns 0 for discrete controls and debounceMs for text edits", () => {
  const base = normalizeConceptDraft(baseConceptInput());

  assert.equal(
    classifyAutoSaveDelay(base, normalizeConceptDraft(baseConceptInput({ name: "Attention v2" }))),
    AUTO_SAVE_DEBOUNCE_MS,
  );
  assert.equal(
    classifyAutoSaveDelay(base, normalizeConceptDraft(baseConceptInput({ definition: "Updated text" }))),
    AUTO_SAVE_DEBOUNCE_MS,
  );
  assert.equal(
    classifyAutoSaveDelay(base, normalizeConceptDraft(baseConceptInput({ aliases: "New alias" }))),
    AUTO_SAVE_DEBOUNCE_MS,
  );

  // Discrete controls save immediately
  assert.equal(
    classifyAutoSaveDelay(base, normalizeConceptDraft(baseConceptInput({ meaning: "thing" }))),
    0,
  );
  assert.equal(
    classifyAutoSaveDelay(base, normalizeConceptDraft(baseConceptInput({ kind: "group" }))),
    0,
  );
  assert.equal(
    classifyAutoSaveDelay(base, normalizeConceptDraft(baseConceptInput({ groupId: "other-group" }))),
    0,
  );
  assert.equal(
    classifyAutoSaveDelay(base, normalizeConceptDraft(baseConceptInput({ sources: [] }))),
    0,
  );
  assert.equal(
    classifyAutoSaveDelay(base, normalizeConceptDraft(baseConceptInput({ visuals: [] }))),
    0,
  );
});

test("scheduler debounces text edits, skips unchanged drafts, and saves discrete edits immediately", async () => {
  const timers = createFakeTimers();
  const initial = normalizeConceptDraft(baseConceptInput());
  const savedNames: string[] = [];
  const statuses: AutoSaveStatus[] = [];

  const scheduler = createAutoSaveScheduler<NormalizedEntityDraft>({
    initialSnapshot: initial,
    initialSignature: serializeEntityDraft(initial),
    getDelay: classifyAutoSaveDelay,
    onSave: async (snap) => {
      savedNames.push(`${snap.name}:${snap.meaning}`);
      return { ok: true };
    },
    onStatusChange: (status) => statuses.push(status),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });

  // Unchanged draft should not schedule a save
  scheduler.update(initial, serializeEntityDraft(initial), { valid: true });
  assert.equal(timers.pendingCount(), 0);
  assert.equal(savedNames.length, 0);

  // Rapid text edits coalesce into a single debounced save
  const edit1 = normalizeConceptDraft(baseConceptInput({ name: "Attention 1" }));
  const edit2 = normalizeConceptDraft(baseConceptInput({ name: "Attention 12" }));
  scheduler.update(edit1, serializeEntityDraft(edit1), { valid: true });
  scheduler.update(edit2, serializeEntityDraft(edit2), { valid: true });
  assert.equal(timers.pendingCount(), 1);
  assert.deepEqual(timers.pendingDelays(), [AUTO_SAVE_DEBOUNCE_MS]);
  assert.equal(savedNames.length, 0);

  timers.runAll();
  await flushMicrotasks();
  assert.deepEqual(savedNames, ["Attention 12:concept"]);
  assert.equal(scheduler.getStatus(), "saved");

  // Discrete control (meaning) saves immediately without waiting for debounce
  const discrete = normalizeConceptDraft(baseConceptInput({ name: "Attention 12", meaning: "thing" }));
  scheduler.update(discrete, serializeEntityDraft(discrete), { valid: true });
  assert.equal(timers.pendingCount(), 0);
  await flushMicrotasks();
  assert.deepEqual(savedNames, ["Attention 12:concept", "Attention 12:thing"]);
  assert.equal(scheduler.getStatus(), "saved");
  assert.ok(statuses.includes("pending"));
  assert.ok(statuses.includes("saving"));
});

test("scheduler skips saving while invalid and resumes once valid", async () => {
  const timers = createFakeTimers();
  const initial = normalizeConceptDraft(baseConceptInput());
  const saved: string[] = [];

  const scheduler = createAutoSaveScheduler<NormalizedEntityDraft>({
    initialSnapshot: initial,
    initialSignature: serializeEntityDraft(initial),
    getDelay: classifyAutoSaveDelay,
    onSave: async (snap) => {
      saved.push(snap.name);
      return { ok: true };
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });

  // Clearing name marks invalid and cancels any pending save
  const empty = normalizeConceptDraft(baseConceptInput({ name: "" }));
  scheduler.update(empty, serializeEntityDraft(empty), { valid: false, reason: "name-required" });
  assert.equal(timers.pendingCount(), 0);
  assert.equal(scheduler.getStatus(), "invalid");
  assert.equal(saved.length, 0);

  // Flushing while invalid does not save corrupt data
  await scheduler.flush();
  assert.equal(saved.length, 0);

  // Typing a valid name resumes auto-save
  const restored = normalizeConceptDraft(baseConceptInput({ name: "Cross-Attention" }));
  scheduler.update(restored, serializeEntityDraft(restored), { valid: true });
  assert.equal(timers.pendingCount(), 1);
  timers.runAll();
  await flushMicrotasks();
  assert.deepEqual(saved, ["Cross-Attention"]);
  assert.equal(scheduler.getStatus(), "saved");
});

test("scheduler flushes pending edits on explicit flush and on dispose", async () => {
  const timers = createFakeTimers();
  const initial = normalizeConceptDraft(baseConceptInput());
  const saved: string[] = [];

  const scheduler = createAutoSaveScheduler<NormalizedEntityDraft>({
    initialSnapshot: initial,
    initialSignature: serializeEntityDraft(initial),
    getDelay: classifyAutoSaveDelay,
    onSave: async (snap) => {
      saved.push(snap.name);
      return { ok: true };
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });

  const edit1 = normalizeConceptDraft(baseConceptInput({ name: "Flushed Name" }));
  scheduler.update(edit1, serializeEntityDraft(edit1), { valid: true });
  assert.equal(timers.pendingCount(), 1);
  assert.equal(saved.length, 0);

  await scheduler.flush();
  assert.equal(timers.pendingCount(), 0);
  assert.deepEqual(saved, ["Flushed Name"]);

  // Another pending edit flushed on unmount/dispose
  const edit2 = normalizeConceptDraft(baseConceptInput({ name: "Unmounted Name" }));
  scheduler.update(edit2, serializeEntityDraft(edit2), { valid: true });
  assert.equal(timers.pendingCount(), 1);
  scheduler.dispose(true);
  assert.equal(timers.pendingCount(), 0);
  await flushMicrotasks();
  assert.deepEqual(saved, ["Flushed Name", "Unmounted Name"]);
});

test("scheduler queues edits made while a save is in flight and runs them when ready", async () => {
  const timers = createFakeTimers();
  const initial = normalizeConceptDraft(baseConceptInput());
  const saved: string[] = [];
  let releaseFirst!: () => void;

  const scheduler = createAutoSaveScheduler<NormalizedEntityDraft>({
    initialSnapshot: initial,
    initialSignature: serializeEntityDraft(initial),
    getDelay: classifyAutoSaveDelay,
    onSave: async (snap) => {
      if (saved.length === 0) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      saved.push(snap.name);
      return { ok: true };
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });

  const edit1 = normalizeConceptDraft(baseConceptInput({ name: "First" }));
  scheduler.update(edit1, serializeEntityDraft(edit1), { valid: true });
  timers.runAll();
  assert.equal(scheduler.getStatus(), "saving");

  // User keeps typing while first save is in flight (and externalBusy is true)
  const edit2 = normalizeConceptDraft(baseConceptInput({ name: "First Second" }));
  scheduler.update(edit2, serializeEntityDraft(edit2), { valid: true }, true);
  assert.equal(saved.length, 0);

  // First save completes; scheduler waits for notifyReady (when React commits new bundle)
  releaseFirst();
  await flushMicrotasks();
  assert.deepEqual(saved, ["First"]);
  assert.equal(timers.pendingCount(), 0);

  // React commits busy=false -> notifyReady schedules the follow-up save
  scheduler.notifyReady();
  assert.equal(timers.pendingCount(), 1);
  timers.runAll();
  await flushMicrotasks();
  assert.deepEqual(saved, ["First", "First Second"]);
  assert.equal(scheduler.getStatus(), "saved");
});
