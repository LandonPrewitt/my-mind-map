import type { ArrowsFile } from "./arrows";
import type { ConceptsFile } from "./concepts";
import type { LayoutFile } from "./layout";
import type { LearningPathFile } from "./learning-path";
import { isUnresolvedSource } from "./primitives";
import type { QuestionsFile } from "./questions";
import type { RelationshipsFile } from "./relationships";
import type { Group, Subgroup, Subject } from "./subject";
import type { TaxonomyFile } from "./taxonomy";
import { isVisualId, visualIds } from "../visuals/catalog";

export type DatasetBundle = {
  subject: Subject;
  concepts: ConceptsFile;
  relationships: RelationshipsFile;
  taxonomy: TaxonomyFile;
  learningPath?: LearningPathFile;
  layout?: LayoutFile;
  questions?: QuestionsFile;
  /** Drawn arrows, separate from relationships. Left out when the map has none. */
  arrows?: ArrowsFile;
};

export type ValidationSeverity = "error" | "warning";

export type ValidationIssue = {
  severity: ValidationSeverity;
  code: string;
  file: string;
  message: string;
};

export type ValidationResult = {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  stats: {
    groups: number;
    concepts: number;
    relationships: number;
    questions: number;
    categories: number;
    chapters: number;
    unresolvedSources: number;
  };
};

function collectSubgroups(
  subgroups: Subgroup[] | undefined,
  seen: Set<string>,
  allGroups: Map<string, { id: string; name: string; parentTags?: string[]; visuals?: string[] }>,
  groupId: string,
  issues: ValidationIssue[],
) {
  if (!subgroups) return;
  for (const sg of subgroups) {
    if (allGroups.has(sg.id)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_SUBGROUP_ID",
        file: "subject.json",
        message: `Duplicate subgroup id "${sg.id}" in group "${groupId}".`,
      });
    } else {
      seen.add(sg.id);
    }
    allGroups.set(sg.id, sg);
    collectSubgroups(sg.subgroups, seen, allGroups, groupId, issues);
  }
}

function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function validateDataset(
  bundle: DatasetBundle,
  options?: { expectedSlug?: string },
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const { subject, concepts: conceptsFile, relationships: relFile, taxonomy: taxFile, learningPath, layout, questions: questionsFile } =
    bundle;

  if (options?.expectedSlug && subject.slug !== options.expectedSlug) {
    issues.push({
      severity: "error",
      code: "SLUG_MISMATCH",
      file: "subject.json",
      message: `subject.slug "${subject.slug}" does not match directory name "${options.expectedSlug}".`,
    });
  }

  // 1. Groups & subgroups
  const groupMap = new Map<string, Group>();
  const groupSubgroups = new Map<string, Set<string>>();
  const allGroupEntities = new Map<
    string,
    { id: string; name: string; parentTags?: string[]; visuals?: string[] }
  >();
  for (const group of subject.groups) {
    if (allGroupEntities.has(group.id)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_GROUP_ID",
        file: "subject.json",
        message: `Duplicate group id "${group.id}".`,
      });
      continue;
    }
    groupMap.set(group.id, group);
    allGroupEntities.set(group.id, group);
    const sgSet = new Set<string>();
    collectSubgroups(group.subgroups, sgSet, allGroupEntities, group.id, issues);
    groupSubgroups.set(group.id, sgSet);
  }

  // 2. Concepts
  const conceptMap = new Map<string, (typeof conceptsFile.concepts)[number]>();
  const conceptNames = new Map<string, string>();
  const groupCounts = new Map<string, number>();
  let unresolvedSources = 0;

  for (const concept of conceptsFile.concepts) {
    if (conceptMap.has(concept.id)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_CONCEPT_ID",
        file: "concepts.json",
        message: `Duplicate concept id "${concept.id}".`,
      });
      continue;
    }
    if (allGroupEntities.has(concept.id)) {
      issues.push({
        severity: "error",
        code: "GROUP_CONCEPT_ID_COLLISION",
        file: "concepts.json",
        message: `Concept id "${concept.id}" collides with a group/subgroup id. Use a distinct id for the group (e.g. "${concept.id}-group").`,
      });
    }
    conceptMap.set(concept.id, concept);

    const lowerName = concept.name.trim().toLowerCase();
    const existingNameId = conceptNames.get(lowerName);
    if (existingNameId) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_CONCEPT_NAME",
        file: "concepts.json",
        message: `Duplicate concept name "${concept.name}" (ids "${existingNameId}" and "${concept.id}").`,
      });
    } else {
      conceptNames.set(lowerName, concept.id);
    }

    if ((concept.groupId || concept.subgroupId) && !groupMap.has(concept.groupId)) {
      issues.push({
        severity: "error",
        code: "UNKNOWN_GROUP_ID",
        file: "concepts.json",
        message: `Concept "${concept.id}" references unknown groupId "${concept.groupId}".`,
      });
    } else {
      groupCounts.set(concept.groupId, (groupCounts.get(concept.groupId) ?? 0) + 1);
      if (concept.subgroupId) {
        const validSubgroups = groupSubgroups.get(concept.groupId);
        if (!validSubgroups?.has(concept.subgroupId)) {
          issues.push({
            severity: "error",
            code: "UNKNOWN_SUBGROUP_ID",
            file: "concepts.json",
            message: `Concept "${concept.id}" references unknown subgroupId "${concept.subgroupId}" in group "${concept.groupId}".`,
          });
        }
      }
    }

    for (const source of concept.sources) {
      if (isUnresolvedSource(source)) {
        unresolvedSources++;
        issues.push({
          severity: "warning",
          code: "UNRESOLVED_SOURCE",
          file: "concepts.json",
          message: `Concept "${concept.id}" has an unresolved source: ${source.note}`,
        });
      }
    }

    if (concept.parentTags.includes(concept.id)) {
      issues.push({
        severity: "error",
        code: "SELF_PARENT_TAG",
        file: "concepts.json",
        message: `Concept "${concept.id}" cannot list itself in parentTags (D06).`,
      });
    }
  }

  for (const [file, nodes] of [
    ["concepts.json", conceptMap.values()],
    ["subject.json", allGroupEntities.values()],
  ] as const) {
    for (const node of nodes) {
      for (const visual of node.visuals ?? []) {
        if (isVisualId(visual)) continue;
        issues.push({
          severity: "warning",
          code: "UNKNOWN_VISUAL",
          file,
          message: `Node "${node.id}" lists unknown visual "${visual}". Available: ${visualIds.join(", ")}.`,
        });
      }
    }
  }

  for (const group of subject.groups) {
    if ((groupCounts.get(group.id) ?? 0) === 0) {
      issues.push({
        severity: "warning",
        code: "EMPTY_GROUP",
        file: "subject.json",
        message: `Group "${group.id}" ("${group.name}") has no concepts.`,
      });
    }
  }

  if (subject.defaultConceptId && !conceptMap.has(subject.defaultConceptId)) {
    issues.push({
      severity: "error",
      code: "UNKNOWN_DEFAULT_CONCEPT",
      file: "subject.json",
      message: `defaultConceptId "${subject.defaultConceptId}" does not match any concept.`,
    });
  }

  // 3. Relationships (endpoints may be concepts OR groups/subgroups)
  const edgeKeys = new Set<string>();
  const incidentCounts = new Map<string, number>();

  for (const rel of relFile.relationships) {
    const fromEntity = conceptMap.get(rel.from) ?? allGroupEntities.get(rel.from);
    const toEntity = conceptMap.get(rel.to) ?? allGroupEntities.get(rel.to);

    if (!fromEntity) {
      issues.push({
        severity: "error",
        code: "UNKNOWN_EDGE_ENDPOINT",
        file: "relationships.json",
        message: `Relationship "${rel.from} -> ${rel.to}" references unknown "from" node "${rel.from}".`,
      });
    }
    if (!toEntity) {
      issues.push({
        severity: "error",
        code: "UNKNOWN_EDGE_ENDPOINT",
        file: "relationships.json",
        message: `Relationship "${rel.from} -> ${rel.to}" references unknown "to" node "${rel.to}".`,
      });
    }
    if (rel.from === rel.to) {
      issues.push({
        severity: "error",
        code: "SELF_RELATIONSHIP",
        file: "relationships.json",
        message: `Node "${rel.from}" has a relationship pointing to itself ("${rel.label}").`,
      });
    }

    const normLabel = normalizePhrase(rel.label);
    const canonicalKey =
      rel.direction === "one"
        ? `${rel.from}->${rel.to}:${normLabel}`
        : [rel.from, rel.to].sort().join("<->") + `:${normLabel}`;

    if (edgeKeys.has(canonicalKey)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_RELATIONSHIP",
        file: "relationships.json",
        message: `Duplicate relationship between "${rel.from}" and "${rel.to}" with label "${rel.label}".`,
      });
    } else {
      edgeKeys.add(canonicalKey);
    }

    if (fromEntity && toEntity) {
      incidentCounts.set(rel.from, (incidentCounts.get(rel.from) ?? 0) + 1);
      incidentCounts.set(rel.to, (incidentCounts.get(rel.to) ?? 0) + 1);

      if (rel.explanation.trim().length > 0) {
        const trivialRestatement = normalizePhrase(`${fromEntity.name} ${rel.label} ${toEntity.name}`);
        if (normalizePhrase(rel.explanation) === trivialRestatement) {
          issues.push({
            severity: "warning",
            code: "TRIVIAL_EDGE_EXPLANATION",
            file: "relationships.json",
            message: `Relationship "${rel.from} (${rel.label}) ${rel.to}" explanation merely restates the label (D05).`,
          });
        }
      }
    }
  }

  for (const concept of conceptsFile.concepts) {
    if ((incidentCounts.get(concept.id) ?? 0) === 0) {
      issues.push({
        severity: "warning",
        code: "ISOLATED_CONCEPT",
        file: "relationships.json",
        message: `Concept "${concept.id}" ("${concept.name}") has no relationships.`,
      });
    }
  }

  // 4. Taxonomy DAG (concepts + categories)
  const categoryMap = new Map<string, (typeof taxFile.categories)[number]>();
  for (const cat of taxFile.categories) {
    if (categoryMap.has(cat.id)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_CATEGORY_ID",
        file: "taxonomy.json",
        message: `Duplicate category id "${cat.id}".`,
      });
      continue;
    }
    categoryMap.set(cat.id, cat);

    if (cat.parents.includes(cat.id)) {
      issues.push({
        severity: "error",
        code: "SELF_PARENT_CATEGORY",
        file: "taxonomy.json",
        message: `Category "${cat.id}" cannot be its own parent.`,
      });
    }
  }

  const parentGraph = new Map<string, string[]>();
  for (const cat of categoryMap.values()) {
    parentGraph.set(cat.id, [...cat.parents]);
  }
  for (const concept of conceptMap.values()) {
    const existing = parentGraph.get(concept.id) ?? [];
    parentGraph.set(concept.id, [...new Set([...existing, ...concept.parentTags])]);
  }
  for (const grp of allGroupEntities.values()) {
    if (!grp.parentTags?.length) continue;
    const existing = parentGraph.get(grp.id) ?? [];
    parentGraph.set(grp.id, [...new Set([...existing, ...grp.parentTags])]);
    for (const tag of grp.parentTags) {
      if (tag === grp.id) {
        issues.push({
          severity: "error",
          code: "SELF_PARENT_TAG",
          file: "subject.json",
          message: `Group "${grp.id}" cannot list itself in parentTags.`,
        });
      } else if (!categoryMap.has(tag) && !conceptMap.has(tag) && !allGroupEntities.has(tag)) {
        issues.push({
          severity: "error",
          code: "UNDECLARED_PARENT_TAG",
          file: "subject.json",
          message: `Group "${grp.id}" references undeclared parent tag "${tag}". Add it to taxonomy.json.`,
        });
      }
    }
  }

  // Verify all referenced parent tags are known (either a concept or a declared category)
  for (const concept of conceptMap.values()) {
    for (const tag of concept.parentTags) {
      if (!categoryMap.has(tag) && !conceptMap.has(tag)) {
        issues.push({
          severity: "error",
          code: "UNDECLARED_PARENT_TAG",
          file: "concepts.json",
          message: `Concept "${concept.id}" references undeclared parent tag "${tag}". Add it to taxonomy.json (with parents: [] if top-level).`,
        });
      }
    }
  }
  for (const cat of categoryMap.values()) {
    for (const parent of cat.parents) {
      if (!categoryMap.has(parent) && !conceptMap.has(parent)) {
        issues.push({
          severity: "error",
          code: "UNDECLARED_PARENT_CATEGORY",
          file: "taxonomy.json",
          message: `Category "${cat.id}" references undeclared parent "${parent}". Add it to taxonomy.json (with parents: [] if top-level).`,
        });
      }
    }
  }

  // Cycle detection via 3-color DFS
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const reportedCycles = new Set<string>();

  function dfs(node: string) {
    color.set(node, 1);
    stack.push(node);
    for (const parent of parentGraph.get(node) ?? []) {
      const state = color.get(parent) ?? 0;
      if (state === 1) {
        const cycleStart = stack.indexOf(parent);
        const cyclePath = [...stack.slice(cycleStart), parent].join(" -> ");
        if (!reportedCycles.has(cyclePath)) {
          reportedCycles.add(cyclePath);
          issues.push({
            severity: "error",
            code: "CIRCULAR_TAXONOMY",
            file: "taxonomy.json",
            message: `Circular category ancestry detected: ${cyclePath}.`,
          });
        }
      } else if (state === 0) {
        dfs(parent);
      }
    }
    stack.pop();
    color.set(node, 2);
  }

  for (const node of parentGraph.keys()) {
    if ((color.get(node) ?? 0) === 0) dfs(node);
  }

  // 5. Learning path (optional)
  if (learningPath) {
    const chapterIds = new Set<string>();
    const visitedInPath = new Set<string>();

    for (const chapter of learningPath.chapters) {
      if (chapterIds.has(chapter.id)) {
        issues.push({
          severity: "error",
          code: "DUPLICATE_CHAPTER_ID",
          file: "learning-path.json",
          message: `Duplicate chapter id "${chapter.id}".`,
        });
      } else {
        chapterIds.add(chapter.id);
      }

      if (chapter.check && chapter.check.correctIndex >= chapter.check.answers.length) {
        issues.push({
          severity: "error",
          code: "INVALID_CHECK_INDEX",
          file: "learning-path.json",
          message: `Chapter "${chapter.id}" check.correctIndex (${chapter.check.correctIndex}) is out of range for ${chapter.check.answers.length} answers.`,
        });
      }

      for (const conceptId of chapter.conceptIds) {
        if (!conceptMap.has(conceptId) && !allGroupEntities.has(conceptId)) {
          issues.push({
            severity: "error",
            code: "UNKNOWN_PATH_CONCEPT",
            file: "learning-path.json",
            message: `Chapter "${chapter.id}" references unknown concept "${conceptId}".`,
          });
        } else if (visitedInPath.has(conceptId)) {
          issues.push({
            severity: "error",
            code: "DUPLICATE_PATH_CONCEPT",
            file: "learning-path.json",
            message: `Concept "${conceptId}" appears more than once in learning-path.json.`,
          });
        } else {
          visitedInPath.add(conceptId);
        }
      }
    }

    for (const concept of conceptsFile.concepts) {
      if (!visitedInPath.has(concept.id)) {
        issues.push({
          severity: "error",
          code: "MISSING_PATH_COVERAGE",
          file: "learning-path.json",
          message: `Concept "${concept.id}" ("${concept.name}") is missing from learning-path.json.`,
        });
      }
    }
  }

  // 6. Layout hints (optional)
  if (layout) {
    if (layout.groups) {
      for (const [groupId, hint] of Object.entries(layout.groups)) {
        if (!groupMap.has(groupId)) {
          issues.push({
            severity: "error",
            code: "UNKNOWN_LAYOUT_GROUP",
            file: "layout.json",
            message: `layout.json references unknown group "${groupId}".`,
          });
        }
        if (hint.anchorConceptId) {
          const anchor = conceptMap.get(hint.anchorConceptId);
          if (!anchor) {
            issues.push({
              severity: "error",
              code: "UNKNOWN_LAYOUT_ANCHOR",
              file: "layout.json",
              message: `layout.json anchorConceptId "${hint.anchorConceptId}" for group "${groupId}" does not exist.`,
            });
          } else if (anchor.groupId !== groupId) {
            issues.push({
              severity: "error",
              code: "MISPLACED_LAYOUT_ANCHOR",
              file: "layout.json",
              message: `layout.json anchorConceptId "${hint.anchorConceptId}" belongs to group "${anchor.groupId}", not "${groupId}".`,
            });
          }
        }
      }
    }
    if (layout.positions) {
      for (const conceptId of Object.keys(layout.positions)) {
        if (!conceptMap.has(conceptId) && !allGroupEntities.has(conceptId)) {
          issues.push({
            severity: "error",
            code: "UNKNOWN_LAYOUT_POSITION",
            file: "layout.json",
            message: `layout.json positions references unknown entity "${conceptId}".`,
          });
        }
      }
    }
  }

  // 7. Questions (optional)
  if (questionsFile) {
    const seenQuestionIds = new Set<string>();
    for (const q of questionsFile.questions) {
      if (seenQuestionIds.has(q.id)) {
        issues.push({
          severity: "error",
          code: "DUPLICATE_QUESTION_ID",
          file: "questions.json",
          message: `Duplicate question id "${q.id}".`,
        });
      } else {
        seenQuestionIds.add(q.id);
      }
      for (const nodeId of q.nodeIds) {
        if (!conceptMap.has(nodeId) && !allGroupEntities.has(nodeId)) {
          issues.push({
            severity: "error",
            code: "UNKNOWN_QUESTION_NODE",
            file: "questions.json",
            message: `Question "${q.id}" references unknown node "${nodeId}".`,
          });
        }
      }
    }
  }

  // 8. Arrows (optional). A broken one is skipped when drawing and dropped on save, so it never blocks a map.
  const arrowIds = new Set<string>();
  for (const arrow of bundle.arrows?.arrows ?? []) {
    const problem = arrowIds.has(arrow.id)
      ? "repeats an arrow id"
      : arrow.from === arrow.to
        ? "points to itself"
        : [arrow.from, arrow.to].some((id) => !conceptMap.has(id) && !allGroupEntities.has(id))
          ? "has an end that is not on this map"
          : "";
    arrowIds.add(arrow.id);
    if (!problem) continue;
    issues.push({
      severity: "warning",
      code: "BROKEN_ARROW",
      file: "arrows.json",
      message: `Arrow "${arrow.id}" (${arrow.from} -> ${arrow.to}) ${problem}, so it is not shown.`,
    });
  }

  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      groups: groupMap.size,
      concepts: conceptMap.size,
      relationships: relFile.relationships.length,
      questions: questionsFile?.questions.length ?? 0,
      categories: categoryMap.size,
      chapters: learningPath?.chapters.length ?? 0,
      unresolvedSources,
    },
  };
}
