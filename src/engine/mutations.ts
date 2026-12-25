import {
  toSlug,
  type Attachment,
  type Concept,
  type NodeMeaning,
  type DatasetBundle,
  type NoteItem,
  type Relationship,
  type Source,
  type StudyQuestion,
} from "../schema";
import { arrowsOf, withArrows } from "./arrows";
import { groupTree, membership } from "./spatial";
import { pickUnusedColor, uniqueGroupColors } from "./groupColors";
import { relationshipKey } from "./questions";

export type ConceptDraft = {
  meaning?: NodeMeaning;
  name: string;
  aliases: string[];
  groupId: string;
  newGroupMeaning?: NodeMeaning;
  newGroupName?: string;
  definition: string;
  studyQuestion?: { prompt: string; answer: string };
  sources: Source[];
  attachments?: Attachment[];
  /** Left out, the node keeps the visuals it has. */
  visuals?: string[];
  parentTags: string[];
};

export type RelationshipDraft = Omit<Relationship, "sources" | "attachments"> & {
  sources?: Source[];
  attachments?: Attachment[];
};

export function addNodeToBundle(bundle: DatasetBundle, draft: ConceptDraft, kind: "concept" | "group") {
  if (kind === "concept") {
    const added = addConceptToBundle(bundle, draft);
    return { bundle: added.bundle, id: added.conceptId };
  }

  const parent = draft.newGroupName
    ? addGroupToBundle(bundle, draft.newGroupName, "", draft.newGroupMeaning)
    : { bundle, groupId: draft.groupId };
  const added = addGroupToBundle(parent.bundle, draft.name, parent.groupId);
  return {
    bundle: updateGroupInBundle(added.bundle, added.groupId, draft),
    id: added.groupId,
  };
}

export function addGroupToBundle(
  bundle: DatasetBundle,
  groupName: string,
  parentId = "",
  meaning: NodeMeaning = "concept",
): { bundle: DatasetBundle; groupId: string } {
  const trimmed = groupName.trim() || "New group";
  const existingIds = new Set([
    ...groupTree(bundle.subject.groups).keys(),
    ...bundle.concepts.concepts.map((c) => c.id),
  ]);
  const baseSlug = toSlug(trimmed) || "group";
  let groupId = existingIds.has(baseSlug) ? `${baseSlug}-group` : baseSlug;
  let n = 2;
  while (existingIds.has(groupId)) {
    groupId = `${baseSlug}-group-${n++}`;
  }
  const color = pickUnusedColor(uniqueGroupColors(bundle.subject.groups).values());
  const groups = structuredClone(bundle.subject.groups);
  if (parentId) {
    const parent = groupTree(groups).get(parentId);
    if (!parent) throw new Error("The selected parent group no longer exists.");
    (parent.group.subgroups ??= []).push({ id: groupId, meaning, name: trimmed });
  } else {
    groups.push({ id: groupId, meaning, name: trimmed, color });
  }
  return {
    groupId,
    bundle: { ...bundle, subject: { ...bundle.subject, groups } },
  };
}

function ensureDeclaredTags(
  bundle: DatasetBundle,
  extraConceptIds: string[],
  tagIds: string[],
): DatasetBundle["taxonomy"] {
  const knownConcepts = new Set([
    ...bundle.concepts.concepts.map((c) => c.id),
    ...extraConceptIds,
  ]);
  const existingCats = new Set(bundle.taxonomy.categories.map((c) => c.id));
  const toAdd: { id: string; parents: string[] }[] = [];

  for (const tag of tagIds) {
    if (!knownConcepts.has(tag) && !existingCats.has(tag)) {
      existingCats.add(tag);
      toAdd.push({ id: tag, parents: [] });
    }
  }

  if (toAdd.length === 0) return bundle.taxonomy;
  return {
    categories: [...bundle.taxonomy.categories, ...toAdd].sort((a, b) =>
      a.id.localeCompare(b.id),
    ),
  };
}

export function addConceptToBundle(
  bundle: DatasetBundle,
  draft: ConceptDraft,
): { bundle: DatasetBundle; conceptId: string } {
  let working = bundle;
  let targetGroupId = draft.groupId;
  if (draft.newGroupName?.trim()) {
    const added = addGroupToBundle(working, draft.newGroupName, "", draft.newGroupMeaning);
    working = added.bundle;
    targetGroupId = added.groupId;
  }

  const existingIds = new Set([...groupTree(working.subject.groups).keys(), ...working.concepts.concepts.map(c => c.id)]);
  const baseSlug = toSlug(draft.name) || "concept";
  let id = baseSlug;
  let n = 2;
  while (existingIds.has(id)) {
    id = `${baseSlug}-${n++}`;
  }

  const parentTags = [
    ...new Set(draft.parentTags.map(toSlug).filter((t) => t && t !== id)),
  ];

  const concept: Concept = {
    id,
    ...(draft.meaning && { meaning: draft.meaning }),
    name: draft.name.trim(),
    aliases: draft.aliases.map((a) => a.trim()).filter(Boolean),
    ...membership(working.subject.groups, targetGroupId),
    definition: draft.definition.trim(),
    qa:
      draft.studyQuestion?.prompt.trim() && draft.studyQuestion?.answer.trim()
        ? [
            {
              prompt: draft.studyQuestion.prompt.trim(),
              answer: draft.studyQuestion.answer.trim(),
              createdAt: new Date().toISOString(),
            },
          ]
        : [],
    notes: [],
    sources: draft.sources,
    attachments: draft.attachments ?? [],
    ...(draft.visuals?.length && { visuals: draft.visuals }),
    parentTags,
  };

  const taxonomy = ensureDeclaredTags(working, [id], parentTags);

  let learningPath = working.learningPath;
  if (learningPath && learningPath.chapters.length > 0) {
    const chapters = learningPath.chapters.map((ch, idx) =>
      idx === learningPath!.chapters.length - 1
        ? { ...ch, conceptIds: [...ch.conceptIds, id] }
        : ch,
    );
    learningPath = { ...learningPath, chapters };
  }

  return {
    conceptId: id,
    bundle: {
      ...working,
      concepts: { concepts: [...working.concepts.concepts, concept] },
      taxonomy,
      learningPath,
    },
  };
}

export function updateConceptInBundle(
  bundle: DatasetBundle,
  conceptId: string,
  draft: ConceptDraft,
): DatasetBundle {
  const existing = bundle.concepts.concepts.find((c) => c.id === conceptId);
  const oldParentId = existing ? (existing.subgroupId ?? existing.groupId) : "";
  let working = bundle;
  let targetGroupId = draft.groupId;
  if (draft.newGroupName?.trim()) {
    const added = addGroupToBundle(working, draft.newGroupName, "", draft.newGroupMeaning);
    working = added.bundle;
    targetGroupId = added.groupId;
  }

  const parentTags = [
    ...new Set(
      draft.parentTags.map(toSlug).filter((t) => t && t !== conceptId),
    ),
  ];

  const concepts = working.concepts.concepts.map((c) => {
    if (c.id !== conceptId) return c;
    const location = membership(working.subject.groups, targetGroupId);
    return {
      ...c,
      ...(draft.meaning && { meaning: draft.meaning }),
      name: draft.name.trim(),
      aliases: draft.aliases.map((a) => a.trim()).filter(Boolean),
      ...location,
      definition: draft.definition.trim(),
      studyQuestion:
        draft.studyQuestion?.prompt.trim() && draft.studyQuestion?.answer.trim()
          ? {
              prompt: draft.studyQuestion.prompt.trim(),
              answer: draft.studyQuestion.answer.trim(),
            }
          : undefined,
      sources: draft.sources,
      attachments: draft.attachments ?? c.attachments ?? [],
      ...(draft.visuals && { visuals: draft.visuals.length ? draft.visuals : undefined }),
      parentTags,
    };
  });

  const taxonomy = ensureDeclaredTags(working, [], parentTags);

  // If group changed and this concept was an anchor for its old group, clear anchor
  let layout = working.layout;
  if (layout?.groups) {
    const updatedGroups = { ...layout.groups };
    let changed = false;
    for (const [gId, hint] of Object.entries(updatedGroups)) {
      if (hint.anchorConceptId === conceptId && gId !== membership(working.subject.groups, targetGroupId).groupId) {
        updatedGroups[gId] = { ...hint, anchorConceptId: undefined };
        changed = true;
      }
    }
    if (changed) layout = { ...layout, groups: updatedGroups };
  }

  const next: DatasetBundle = {
    ...working,
    concepts: { concepts },
    taxonomy,
    layout,
  };
  return oldParentId && oldParentId !== targetGroupId
    ? dissolveEmptyGroups(next, [oldParentId])
    : next;
}

export function deleteConceptFromBundle(
  bundle: DatasetBundle,
  conceptId: string,
): DatasetBundle {
  const deleted = bundle.concepts.concepts.find((c) => c.id === conceptId);
  const parentId = deleted ? (deleted.subgroupId ?? deleted.groupId) : "";
  const retainTag = bundle.taxonomy.categories.some(c => c.id === conceptId);
  const remaining = bundle.concepts.concepts.filter((c) => c.id !== conceptId);

  const cleanedConcepts = remaining.map((c) => {
    if (retainTag || !c.parentTags.includes(conceptId)) return c;
    return { ...c, parentTags: c.parentTags.filter((t) => t !== conceptId) };
  });

  const removedRelKeys = new Set(
    bundle.relationships.relationships
      .filter((r) => r.from === conceptId || r.to === conceptId)
      .map(relationshipKey),
  );
  const relationships = bundle.relationships.relationships.filter(
    (r) => r.from !== conceptId && r.to !== conceptId,
  );

  const taxonomy = {
    categories: bundle.taxonomy.categories.map((cat) => ({
      ...cat,
      parents: retainTag ? cat.parents : cat.parents.filter((p) => p !== conceptId),
    })),
  };

  const questions = bundle.questions
    ? {
        questions: bundle.questions.questions.map((q) => ({
          ...q,
          nodeIds: q.nodeIds.filter((id) => id !== conceptId),
          unlinkedNodeIds: (q.unlinkedNodeIds ?? []).filter((id) => id !== conceptId),
          relationshipIds: (q.relationshipIds ?? []).filter(
            (key) => !removedRelKeys.has(key),
          ),
        })),
      }
    : undefined;

  let learningPath = bundle.learningPath;
  if (learningPath) {
    const chapters = learningPath.chapters
      .map((ch) => ({
        ...ch,
        conceptIds: ch.conceptIds.filter((id) => id !== conceptId),
      }))
      .filter((ch) => ch.conceptIds.length > 0);
    learningPath = chapters.length ? { ...learningPath, chapters } : undefined;
  }

  let layout = bundle.layout;
  if (layout) {
    const groups = layout.groups
      ? Object.fromEntries(
          Object.entries(layout.groups).map(([gId, hint]) => [
            gId,
            hint.anchorConceptId === conceptId
              ? { ...hint, anchorConceptId: undefined }
              : hint,
          ]),
        )
      : undefined;
    const positions = layout.positions ? { ...layout.positions } : undefined;
    if (positions) delete positions[conceptId];
    layout = { ...layout, groups, positions };
  }

  const subject =
    bundle.subject.defaultConceptId === conceptId
      ? { ...bundle.subject, defaultConceptId: remaining[0]?.id }
      : bundle.subject;

  const next: DatasetBundle = {
    ...bundle,
    subject: {
      ...subject,
      groups: retainTag ? subject.groups : removeGroupTag(subject.groups, conceptId),
    },
    concepts: { concepts: cleanedConcepts },
    relationships: { relationships },
    taxonomy,
    learningPath,
    layout,
    questions,
  };
  const connected = withArrows(next, arrowsOf(next).filter((a) => a.from !== conceptId && a.to !== conceptId));
  return parentId ? dissolveEmptyGroups(connected, [parentId]) : connected;
}

export function addRelationshipToBundle(
  bundle: DatasetBundle,
  rel: RelationshipDraft,
): DatasetBundle {
  return {
    ...bundle,
    relationships: {
      relationships: [
        ...bundle.relationships.relationships,
        {
          ...rel,
          label: rel.label.trim(),
          explanation: rel.explanation.trim(),
          sources: rel.sources ?? [],
          attachments: rel.attachments ?? [],
        },
      ],
    },
  };
}

export function updateRelationshipInBundle(
  bundle: DatasetBundle,
  target: Relationship,
  next: RelationshipDraft,
): DatasetBundle {
  const idx = bundle.relationships.relationships.indexOf(target);
  if (idx < 0) return bundle;
  const copy = [...bundle.relationships.relationships];
  copy[idx] = {
    ...next,
    label: next.label.trim(),
    explanation: next.explanation.trim(),
    sources: next.sources ?? target.sources ?? [],
    attachments: next.attachments ?? target.attachments ?? [],
  };
  return {
    ...bundle,
    relationships: { relationships: copy },
  };
}

export function deleteRelationshipFromBundle(
  bundle: DatasetBundle,
  target: Relationship,
): DatasetBundle {
  const targetKey = relationshipKey(target);
  const questions = bundle.questions
    ? {
        questions: bundle.questions.questions.map((q) => ({
          ...q,
          relationshipIds: (q.relationshipIds ?? []).filter(
            (key) => key !== targetKey,
          ),
        })),
      }
    : undefined;
  return {
    ...bundle,
    relationships: {
      relationships: bundle.relationships.relationships.filter((r) => r !== target),
    },
    questions,
  };
}

export type GroupDraft = {
  meaning?: NodeMeaning;
  name: string;
  aliases: string[];
  definition?: string;
  studyQuestion?: { prompt: string; answer: string };
  sources: Source[];
  attachments?: Attachment[];
  /** Left out, the node keeps the visuals it has. */
  visuals?: string[];
  parentTags: string[];
};

function mapSubgroupTree(
  subgroups: DatasetBundle["subject"]["groups"][number]["subgroups"],
  targetId: string,
  updater: (sg: NonNullable<DatasetBundle["subject"]["groups"][number]["subgroups"]>[number]) => NonNullable<DatasetBundle["subject"]["groups"][number]["subgroups"]>[number],
): DatasetBundle["subject"]["groups"][number]["subgroups"] {
  if (!subgroups) return subgroups;
  return subgroups.map((sg) => {
    const next = sg.id === targetId ? updater(sg) : sg;
    return next.subgroups
      ? { ...next, subgroups: mapSubgroupTree(next.subgroups, targetId, updater) }
      : next;
  });
}

export function updateGroupInBundle(
  bundle: DatasetBundle,
  groupId: string,
  draft: GroupDraft,
): DatasetBundle {
  const normalizedTags = [
    ...new Set(draft.parentTags.map(toSlug).filter((t) => t && t !== groupId)),
  ];
  const patch = {
    ...(draft.meaning && { meaning: draft.meaning }),
    name: draft.name.trim(),
    aliases: draft.aliases.map((a) => a.trim()).filter(Boolean),
    definition: draft.definition?.trim() || undefined,
    studyQuestion:
      draft.studyQuestion?.prompt.trim() && draft.studyQuestion?.answer.trim()
        ? {
            prompt: draft.studyQuestion.prompt.trim(),
            answer: draft.studyQuestion.answer.trim(),
          }
        : undefined,
    sources: draft.sources.length ? draft.sources : undefined,
    ...(draft.attachments !== undefined
      ? { attachments: draft.attachments.length ? draft.attachments : undefined }
      : {}),
    ...(draft.visuals && { visuals: draft.visuals.length ? draft.visuals : undefined }),
    parentTags: normalizedTags.length ? normalizedTags : undefined,
  };

  const groups = bundle.subject.groups.map((g) => {
    if (g.id === groupId) {
      return { ...g, ...patch };
    }
    return g.subgroups
      ? {
          ...g,
          subgroups: mapSubgroupTree(g.subgroups, groupId, (sg) => ({
            ...sg,
            ...patch,
          })),
        }
      : g;
  });

  const taxonomy = ensureDeclaredTags(bundle, [groupId], normalizedTags);

  return {
    ...bundle,
    subject: { ...bundle.subject, groups },
    taxonomy,
  };
}

/**
 * Update only the Markdown definition of an existing concept, group, or subgroup,
 * preserving all other fields, layout, and group membership.
 */
export function updateEntityDefinitionInBundle(
  bundle: DatasetBundle,
  entityId: string,
  definition: string,
): DatasetBundle {
  const concept = bundle.concepts.concepts.find((c) => c.id === entityId);
  if (concept) {
    return updateConceptInBundle(bundle, entityId, {
      meaning: concept.meaning,
      name: concept.name,
      aliases: concept.aliases,
      groupId: concept.subgroupId ?? concept.groupId ?? "",
      definition,
      studyQuestion: concept.studyQuestion,
      sources: concept.sources,
      attachments: concept.attachments,
      parentTags: concept.parentTags,
    });
  }

  const groupEntry = groupTree(bundle.subject.groups).get(entityId);
  if (groupEntry) {
    const g = groupEntry.group;
    return updateGroupInBundle(bundle, entityId, {
      meaning: g.meaning,
      name: g.name,
      aliases: g.aliases ?? [],
      definition,
      studyQuestion: g.studyQuestion,
      sources: g.sources ?? [],
      attachments: g.attachments,
      parentTags: g.parentTags ?? [],
    });
  }

  return bundle;
}

/**
 * Update only the display name of an existing concept, group, or subgroup,
 * preserving all other fields, layout, and group membership.
 */
export function updateEntityNameInBundle(
  bundle: DatasetBundle,
  entityId: string,
  name: string,
): DatasetBundle {
  const trimmed = name.trim();
  if (!trimmed) return bundle;

  const concept = bundle.concepts.concepts.find((c) => c.id === entityId);
  if (concept) {
    if (concept.name === trimmed) return bundle;
    return updateConceptInBundle(bundle, entityId, {
      meaning: concept.meaning,
      name: trimmed,
      aliases: concept.aliases,
      groupId: concept.subgroupId ?? concept.groupId ?? "",
      definition: concept.definition,
      studyQuestion: concept.studyQuestion,
      sources: concept.sources,
      attachments: concept.attachments,
      parentTags: concept.parentTags,
    });
  }

  const groupEntry = groupTree(bundle.subject.groups).get(entityId);
  if (groupEntry) {
    const g = groupEntry.group;
    if (g.name === trimmed) return bundle;
    return updateGroupInBundle(bundle, entityId, {
      meaning: g.meaning,
      name: trimmed,
      aliases: g.aliases ?? [],
      definition: g.definition ?? "",
      studyQuestion: g.studyQuestion,
      sources: g.sources ?? [],
      attachments: g.attachments,
      parentTags: g.parentTags ?? [],
    });
  }

  return bundle;
}

export type QaNoteAddition =
  | { kind: "qa"; prompt: string; answer: string }
  | { kind: "note"; text: string };

export function addQaOrNoteToBundle(
  bundle: DatasetBundle,
  entityId: string,
  addition: QaNoteAddition,
): DatasetBundle {
  const now = new Date().toISOString();
  const isConcept = bundle.concepts.concepts.some((c) => c.id === entityId);

  if (isConcept) {
    return {
      ...bundle,
      concepts: {
        concepts: bundle.concepts.concepts.map((c) => {
          if (c.id !== entityId) return c;
          const existingQa: StudyQuestion[] = [...(c.qa ?? [])];
          if (
            c.studyQuestion &&
            !existingQa.some((q) => q.prompt === c.studyQuestion!.prompt)
          ) {
            existingQa.unshift(c.studyQuestion);
          }
          const existingNotes: NoteItem[] = [...(c.notes ?? [])];
          if (addition.kind === "qa") {
            existingQa.push({
              prompt: addition.prompt.trim(),
              answer: addition.answer.trim(),
              createdAt: now,
            });
          } else {
            existingNotes.push({
              text: addition.text.trim(),
              createdAt: now,
            });
          }
          return {
            ...c,
            studyQuestion: undefined,
            qa: existingQa,
            notes: existingNotes,
          };
        }),
      },
    };
  }

  const updateGroupNode = <
    T extends {
      studyQuestion?: StudyQuestion;
      qa?: StudyQuestion[];
      notes?: NoteItem[];
    },
  >(
    node: T,
  ): T => {
    const existingQa: StudyQuestion[] = [...(node.qa ?? [])];
    if (
      node.studyQuestion &&
      !existingQa.some((q) => q.prompt === node.studyQuestion!.prompt)
    ) {
      existingQa.unshift(node.studyQuestion);
    }
    const existingNotes: NoteItem[] = [...(node.notes ?? [])];
    if (addition.kind === "qa") {
      existingQa.push({
        prompt: addition.prompt.trim(),
        answer: addition.answer.trim(),
        createdAt: now,
      });
    } else {
      existingNotes.push({
        text: addition.text.trim(),
        createdAt: now,
      });
    }
    return {
      ...node,
      studyQuestion: undefined,
      qa: existingQa,
      notes: existingNotes,
    };
  };

  return {
    ...bundle,
    subject: {
      ...bundle.subject,
      groups: bundle.subject.groups.map((g) => {
        if (g.id === entityId) return updateGroupNode(g);
        return g.subgroups
          ? {
              ...g,
              subgroups: mapSubgroupTree(g.subgroups, entityId, updateGroupNode),
            }
          : g;
      }),
    },
  };
}

export function removeQaOrNoteFromBundle(
  bundle: DatasetBundle,
  entityId: string,
  kind: "qa" | "note",
  index: number,
): DatasetBundle {
  const isConcept = bundle.concepts.concepts.some((c) => c.id === entityId);

  if (isConcept) {
    return {
      ...bundle,
      concepts: {
        concepts: bundle.concepts.concepts.map((c) => {
          if (c.id !== entityId) return c;
          const existingQa: StudyQuestion[] = [...(c.qa ?? [])];
          if (
            c.studyQuestion &&
            !existingQa.some((q) => q.prompt === c.studyQuestion!.prompt)
          ) {
            existingQa.unshift(c.studyQuestion);
          }
          const existingNotes: NoteItem[] = [...(c.notes ?? [])];
          if (kind === "qa") existingQa.splice(index, 1);
          else existingNotes.splice(index, 1);
          return {
            ...c,
            studyQuestion: undefined,
            qa: existingQa,
            notes: existingNotes,
          };
        }),
      },
    };
  }

  const updateGroupNode = <
    T extends {
      studyQuestion?: StudyQuestion;
      qa?: StudyQuestion[];
      notes?: NoteItem[];
    },
  >(
    node: T,
  ): T => {
    const existingQa: StudyQuestion[] = [...(node.qa ?? [])];
    if (
      node.studyQuestion &&
      !existingQa.some((q) => q.prompt === node.studyQuestion!.prompt)
    ) {
      existingQa.unshift(node.studyQuestion);
    }
    const existingNotes: NoteItem[] = [...(node.notes ?? [])];
    if (kind === "qa") existingQa.splice(index, 1);
    else existingNotes.splice(index, 1);
    return {
      ...node,
      studyQuestion: undefined,
      qa: existingQa,
      notes: existingNotes,
    };
  };

  return {
    ...bundle,
    subject: {
      ...bundle.subject,
      groups: bundle.subject.groups.map((g) => {
        if (g.id === entityId) return updateGroupNode(g);
        return g.subgroups
          ? {
              ...g,
              subgroups: mapSubgroupTree(g.subgroups, entityId, updateGroupNode),
            }
          : g;
      }),
    },
  };
}

function removeGroupTag(groups: DatasetBundle["subject"]["groups"], id: string): DatasetBundle["subject"]["groups"] {
  return groups.map(g => ({
    ...g,
    parentTags: g.parentTags?.filter(t => t !== id),
    subgroups: g.subgroups && removeGroupTag(g.subgroups, id),
  }));
}

export function conceptToGroup(bundle: DatasetBundle, id: string): DatasetBundle {
  const next = structuredClone(bundle);
  const concepts = next.concepts.concepts;
  const index = concepts.findIndex(c => c.id === id);
  if (index < 0) return bundle;
  const [{ groupId, subgroupId, definition, ...fields }] = concepts.splice(index, 1);
  const group = { ...fields, definition: definition || undefined };
  const parent = groupTree(next.subject.groups).get(subgroupId ?? groupId);
  (parent ? (parent.group.subgroups ??= []) : next.subject.groups).push(group);
  if (next.subject.defaultConceptId === id) next.subject.defaultConceptId = concepts[0]?.id;
  const hint = next.layout?.groups?.[groupId];
  if (hint?.anchorConceptId === id) delete hint.anchorConceptId;
  // Existing taxonomy references still require a declared category.
  const referenced = next.concepts.concepts.some(c => c.parentTags.includes(id))
    || next.taxonomy.categories.some(cat => cat.parents.includes(id));
  if (referenced) next.taxonomy = ensureDeclaredTags(next, [], [id]);
  return next;
}

// Lift direct children one level while keeping deeper relationships intact.
export function dissolveGroup(bundle: DatasetBundle, id: string, convert: boolean): DatasetBundle {
  const next = structuredClone(bundle);
  const groups = next.subject.groups;
  const tree = groupTree(groups);
  const entry = tree.get(id);
  if (!entry) return bundle;
  const { parent, group } = entry;
  const siblings = parent ? tree.get(parent)!.group.subgroups! : groups;
  siblings.splice(siblings.indexOf(group), 1, ...(group.subgroups ?? []));
  if (next.layout?.groups) delete next.layout.groups[id];
  for (const c of next.concepts.concepts) {
    if (c.groupId !== id && c.subgroupId !== id) continue;
    const location = c.subgroupId ?? c.groupId;
    Object.assign(c, membership(groups, location === id ? parent : location));
  }
  if (!convert) {
    const deleted = deleteConceptFromBundle(next, id);
    return parent ? dissolveEmptyGroups(deleted, [parent]) : deleted;
  }

  const tags = group.parentTags ?? [];
  next.taxonomy = ensureDeclaredTags(next, [id], tags);
  let name = group.name;
  let suffix = 2;
  while (next.concepts.concepts.some(c => c.name.toLowerCase() === name.toLowerCase()))
    name = group.name + " " + suffix++;
  next.concepts.concepts.push({
    id, name, ...(group.sharedId && { sharedId: group.sharedId }), meaning: group.meaning ?? "concept", ...membership(groups, parent),
    aliases: group.aliases ?? [],
    definition: group.definition ?? "",
    sources: group.sources ?? [],
    attachments: group.attachments ?? [],
    ...(group.visuals && { visuals: group.visuals }),
    qa: group.qa ?? [], notes: group.notes ?? [], studyQuestion: group.studyQuestion,
    parentTags: tags,
  });
  const chapters = next.learningPath?.chapters;
  if (chapters?.length && !chapters.some(ch => ch.conceptIds.includes(id)))
    chapters[chapters.length - 1].conceptIds.push(id);
  return next;
}

function isGroupEmpty(bundle: DatasetBundle, groupId: string): boolean {
  const entry = groupTree(bundle.subject.groups).get(groupId);
  if (!entry) return false;
  if (entry.group.subgroups?.length) return false;
  return !bundle.concepts.concepts.some((c) => (c.subgroupId ?? c.groupId) === groupId);
}

/**
 * Converts empty groups (no direct subgroups and no direct concepts) into individual nodes,
 * preserving each group's parent container (if nested) or making it standalone (if top-level).
 * When `candidateIds` is provided, only those specific group IDs are checked.
 */
export function dissolveEmptyGroups(
  bundle: DatasetBundle,
  candidateIds?: Iterable<string>,
): DatasetBundle {
  const ids = candidateIds
    ? [...new Set(candidateIds)].filter(Boolean)
    : [...groupTree(bundle.subject.groups).keys()];
  let working = bundle;
  for (const id of ids) {
    if (isGroupEmpty(working, id)) {
      working = dissolveGroup(working, id, true);
    }
  }
  return working;
}

export function collectAttachmentFilenames(bundle: DatasetBundle): Set<string> {
  const names = new Set<string>();
  for (const c of bundle.concepts.concepts) {
    for (const att of c.attachments ?? []) names.add(att.filename);
  }
  for (const entry of groupTree(bundle.subject.groups).values()) {
    for (const att of entry.group.attachments ?? []) names.add(att.filename);
  }
  for (const r of bundle.relationships.relationships) {
    for (const att of r.attachments ?? []) names.add(att.filename);
  }
  return names;
}
