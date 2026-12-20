import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConfirmProvider } from "../src/components/ui/ConfirmDialog";
import { QuestionsPane } from "../src/QuestionsPane";
import assert from "node:assert/strict";
import {
  ConceptsFileSchema,
  QuestionsFileSchema,
  RelationshipsFileSchema,
  validateDataset,
  type DatasetBundle,
} from "../src/schema/index.ts";
import {
  addNodeToBundle,
  addRelationshipToBundle,
  deleteConceptFromBundle,
  deleteRelationshipFromBundle,
} from "../src/engine/mutations.ts";
import {
  addQuestionToBundle,
  attachNodeToQuestionInBundle,
  attachRelationshipToQuestionInBundle,
  createRelationshipId,
  deleteQuestionFromBundle,
  detectMatchingNodeIds,
  groupQuestions,
  isUnresolvedNode,
  unlinkNodeFromQuestionInBundle,
  updateConceptDefinitionInBundle,
  updateQuestionInBundle,
} from "../src/engine/questions.ts";
import { buildGraphModel } from "../src/engine/graphModel.ts";

function makeBaseBundle(): DatasetBundle {
  return {
    subject: {
      schemaVersion: 1,
      slug: "test-map",
      title: "Test Map",
      scope: "Unit test scope",
      omissions: [],
      learningGoals: ["Verify questions workflow"],
      groups: [{ id: "core", name: "Core", meaning: "concept" }],
    },
    concepts: {
      concepts: [
        {
          id: "weights",
          meaning: "concept",
          name: "Weights",
          aliases: ["Model weights"],
          groupId: "core",
          definition: "Learned numeric parameters stored inside a neural network layer.",
          qa: [],
          notes: [],
          sources: [],
          parentTags: [],
        },
        {
          id: "loss",
          meaning: "concept",
          name: "Loss",
          aliases: [],
          groupId: "core",
          definition: "Scalar objective value measuring prediction error during training.",
          qa: [],
          notes: [],
          sources: [],
          parentTags: [],
        },
      ],
    },
    relationships: { relationships: [] },
    taxonomy: { categories: [] },
  };
}

// 1. Title-only unresolved node & relationship with empty explanation validate cleanly
let bundle = makeBaseBundle();
const addedModel = addNodeToBundle(
  bundle,
  {
    name: "Molecular model",
    groupId: "",
    aliases: [],
    definition: "",
    sources: [],
    parentTags: [],
  },
  "concept",
);
bundle = addedModel.bundle;
const addedQuant = addNodeToBundle(
  bundle,
  {
    name: "Quantizing",
    groupId: "",
    aliases: [],
    definition: "",
    sources: [],
    parentTags: [],
  },
  "concept",
);
bundle = addedQuant.bundle;

assert.equal(ConceptsFileSchema.safeParse(bundle.concepts).success, true);
assert.equal(
  isUnresolvedNode({ kind: "concept", definition: bundle.concepts.concepts[2]!.definition }),
  true,
);

const relId = createRelationshipId(bundle, addedModel.id, "quantizes", "weights");
const rel = {
  id: relId,
  from: addedModel.id,
  to: "weights",
  direction: "one" as const,
  label: "quantizes",
  explanation: "",
};
bundle = addRelationshipToBundle(bundle, rel);
assert.equal(RelationshipsFileSchema.safeParse(bundle.relationships).success, true);
assert.equal(validateDataset(bundle, { expectedSlug: "test-map" }).ok, true);

// 2. Word-boundary detection on names & aliases (no substring false positives)
const entities = [
  { id: "weights", name: "Weights", aliases: ["Model weights"] },
  { id: "loss", name: "Loss", aliases: [] },
  { id: "molecular-model", name: "Molecular model", aliases: [] },
];
assert.deepEqual(
  detectMatchingNodeIds(
    "How does an 8-bit molecular model compress model weights without gloss?",
    entities,
  ),
  ["molecular-model", "weights"],
);

// 3. Adding, unlinking, answering, quick-fill, reopening, and grouping questions
const q1Res = addQuestionToBundle(bundle, {
  prompt: "How does an 8-bit molecular model compress weights?",
  createdAt: "2026-01-01T10:00:00.000Z",
});
bundle = q1Res.bundle;
let q1 = bundle.questions!.questions.find((q) => q.id === q1Res.questionId)!;
assert.deepEqual(q1.nodeIds, ["molecular-model", "weights"]);
assert.equal(q1.answeredAt, undefined);

// Unlinking sticks when editing prompt/answer
bundle = unlinkNodeFromQuestionInBundle(bundle, q1.id, "weights");
bundle = updateQuestionInBundle(bundle, q1.id, {
  prompt: "How does an 8-bit molecular model compress weights and reduce loss?",
});
q1 = bundle.questions!.questions.find((q) => q.id === q1.id)!;
assert.equal(q1.nodeIds.includes("weights"), false);
assert.equal(q1.nodeIds.includes("loss"), true);

// Re-attaching node explicitly overrides unlink; answering detects nodes in answer too
bundle = attachNodeToQuestionInBundle(bundle, q1.id, "weights");
bundle = attachRelationshipToQuestionInBundle(bundle, q1.id, rel);
bundle = updateQuestionInBundle(bundle, q1.id, {
  answer: "Quantizing maps weights to lower-precision integers to shrink memory.",
});
q1 = bundle.questions!.questions.find((q) => q.id === q1.id)!;
assert.equal(Boolean(q1.answeredAt), true);
assert.equal(q1.nodeIds.includes("quantizing"), true);
assert.equal(q1.relationshipIds.includes(relId), true);

// Quick-fill resolves stub node
bundle = updateConceptDefinitionInBundle(
  bundle,
  addedQuant.id,
  "Reducing numeric precision of parameters to save memory and compute.",
);
const resolvedQuant = bundle.concepts.concepts.find((c) => c.id === addedQuant.id)!;
assert.equal(isUnresolvedNode({ kind: "concept", definition: resolvedQuant.definition }), false);

// Second unanswered question to check chronological grouping & sorting
const q2Res = addQuestionToBundle(bundle, {
  prompt: "Why does loss spike during training?",
  createdAt: "2026-01-01T11:00:00.000Z",
});
bundle = q2Res.bundle;
const q3Res = addQuestionToBundle(bundle, {
  prompt: "When should weights be frozen?",
  createdAt: "2026-01-01T09:00:00.000Z",
});
bundle = q3Res.bundle;

assert.equal(QuestionsFileSchema.safeParse(bundle.questions).success, true);
assert.equal(validateDataset(bundle, { expectedSlug: "test-map" }).ok, true);

const groupedOldest = groupQuestions(bundle.questions!.questions, "oldest");
assert.deepEqual(
  groupedOldest.unanswered.map((q) => q.id),
  [q3Res.questionId, q2Res.questionId],
);
assert.deepEqual(
  groupedOldest.answered.map((q) => q.id),
  [q1Res.questionId],
);

const groupedNewest = groupQuestions(bundle.questions!.questions, "newest");
assert.deepEqual(
  groupedNewest.unanswered.map((q) => q.id),
  [q2Res.questionId, q3Res.questionId],
);

// GraphModel surfaces questions per entity
const model = buildGraphModel(bundle);
assert.equal(model.questionsForEntity("weights").length, 2);
assert.equal(model.questionsForEntity("quantizing").length, 1);

// Expanding a card replaces its summary with a single selectable prompt.
for (const selectedQuestionId of ["", q2Res.questionId, q1Res.questionId]) {
  const noop = () => {};
  const save = async () => ({ ok: true });
  const pane = createElement(QuestionsPane, {
    open: true, model, bundle, selectedQuestionId, canEdit: true, busy: false,
    onSelectQuestion: noop, onClose: noop, onJumpToEntity: noop, onEditEntity: noop,
    onCreateNodeFromQuestion: save, onCreateRelationshipFromQuestion: save, onSaveBundle: save,
  });
  const html = renderToStaticMarkup(createElement(ConfirmProvider, { children: pane }));
  const visible = html.replace(/<[^>]+>/g, "");
  for (const question of model.questions) {
    assert.equal(visible.split(question.prompt).length - 1, 1, question.prompt);
  }
  assert.equal(html.includes("data-tour-phrases"), !!selectedQuestionId);
  assert.equal(html.includes("Collapse question"), !!selectedQuestionId);
}

// Reopen clears answeredAt
bundle = updateQuestionInBundle(bundle, q1.id, { answer: "" });
assert.equal(
  bundle.questions!.questions.find((q) => q.id === q1.id)!.answeredAt,
  undefined,
);

// Deleting a question preserves nodes and relationships on the map
const nodeCountBefore = bundle.concepts.concepts.length;
const relCountBefore = bundle.relationships.relationships.length;
bundle = deleteQuestionFromBundle(bundle, q3Res.questionId);
assert.equal(bundle.concepts.concepts.length, nodeCountBefore);
assert.equal(bundle.relationships.relationships.length, relCountBefore);

// Deleting a concept cleans its IDs from questions.json so dataset stays valid
bundle = deleteConceptFromBundle(bundle, "loss");
assert.equal(validateDataset(bundle, { expectedSlug: "test-map" }).ok, true);

// Deleting a relationship cleans its ID from questions.json
bundle = deleteRelationshipFromBundle(bundle, bundle.relationships.relationships[0]!);
assert.equal(
  bundle.questions!.questions.every((q) => !q.relationshipIds.includes(relId)),
  true,
);

console.log("All questions tests passed.");
