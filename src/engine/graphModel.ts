import { DEFAULT_PALETTE, uniqueGroupColors } from "./groupColors";
import type { NodeMeaning } from "../schema";
import { manualContainers } from "./spatial";
import type {
  Attachment,
  Chapter,
  Concept,
  DatasetBundle,
  Group,
  NoteItem,
  Point,
  Question,
  Relationship,
  Source,
  StudyQuestion,
  Subgroup,
  Subject,
  SubjectUserState,
} from "../schema";

export type ConceptView = Concept & {
  meaning: NodeMeaning;
  groupIndex: number;
  groupName: string;
  color: string;
  /** Full spatial path of IDs: [groupId, ...subgroupIds] */
  groupPathIds: string[];
  /** Full spatial path of display names: [groupName, ...subgroupNames] */
  groupPathNames: string[];
  /** Normalized Q&A list (merges `qa` and any legacy `studyQuestion`) */
  qa: StudyQuestion[];
  notes: NoteItem[];
  attachments: Attachment[];
  visuals: string[];
};

export type GroupView = {
  id: string;
  name: string;
  index: number;
  color: string;
  concepts: ConceptView[];
  anchorConceptId?: string;
  center: Point;
  width: number;
  height: number;
};

export type TaxonomyTree = {
  /** conceptId -> resolved ancestor & custom tag IDs */
  tags: Record<string, string[]>;
  /** conceptId -> concept display name (for "Open X as a term") */
  terms: Map<string, string>;
  /** nodeId -> direct parent tag IDs */
  graph: Map<string, string[]>;
  /** All known category/concept tag IDs sorted */
  options: string[];
  suggestionIds: string[];
  ancestors: (root: string) => string[];
};

export type LearningStep = {
  conceptId: string;
  chapterIndex: number;
  chapterId: string;
};

export type LearningPathView = {
  title: string;
  completionPrompt?: string;
  chapters: (Chapter & { steps: LearningStep[] })[];
  steps: LearningStep[];
};

export type GroupContainer = {
  id: string;
  name: string;
  depth: number;
  color: string;
  center: Point;
  width: number;
  height: number;
};

export type NodeBounds = {
  center: Point;
  halfW: number;
  halfH: number;
};

export type GraphEntity = {
  meaning: NodeMeaning;
  id: string;
  name: string;
  kind: "concept" | "group";
  color: string;
  groupId: string;
  groupName: string;
  depth?: number;
  aliases: string[];
  definition?: string;
  studyQuestion?: StudyQuestion;
  qa: StudyQuestion[];
  notes: NoteItem[];
  sources: Source[];
  attachments: Attachment[];
  visuals: string[];
  parentTags: string[];
};

export type GraphModel = {
  subject: Subject;
  groups: GroupView[];
  groupById: Map<string, GroupView>;
  /** All spatial containers (depth 0 groups + nested subgroups), sorted outer-to-inner */
  containers: GroupContainer[];
  concepts: ConceptView[];
  conceptById: Map<string, ConceptView>;
  /** Unified lookup for both concepts and group/subgroup nodes */
  entityById: Map<string, GraphEntity>;
  /** Geometric bounds for clipping edges to either concept chips or group boxes */
  boundsById: Map<string, NodeBounds>;
  relationships: Relationship[];
  questions: Question[];
  questionsForEntity: (entityId: string) => Question[];
  points: Map<string, Point>;
  defaultConceptId: string;
  learningPath: LearningPathView | null;
  related: (nodeId: string) => Relationship[];
  groupLabel: (id: string) => string;
  matchesTag: (tree: TaxonomyTree, conceptId: string, tag: string) => boolean;
  buildTaxonomy: (tagEdits: SubjectUserState["tagEdits"]) => TaxonomyTree;
};

export function formatTag(tag: string, model?: GraphModel): string {
  if (tag.startsWith("@")) {
    const id = tag.slice(1);
    return model ? model.groupLabel(id) : id;
  }
  return "#" + tag;
}

function normalizeQa(
  qa?: StudyQuestion[],
  legacy?: StudyQuestion,
): StudyQuestion[] {
  const list = qa ? [...qa] : [];
  if (
    legacy &&
    !list.some((item) => item.prompt.trim() === legacy.prompt.trim())
  ) {
    list.unshift(legacy);
  }
  return list;
}

function indexSubgroups(
  subgroups: Subgroup[] | undefined,
  parentIds: string[],
  parentNames: string[],
  depth: number,
  topGroupId: string,
  topGroupName: string,
  color: string,
  pathMap: Map<string, { ids: string[]; names: string[] }>,
  labelMap: Map<string, string>,
  entityById: Map<string, GraphEntity>,
) {
  if (!subgroups) return;
  for (const sg of subgroups) {
    const ids = [...parentIds, sg.id];
    const names = [...parentNames, sg.name];
    pathMap.set(sg.id, { ids, names });
    labelMap.set(sg.id, sg.name);
    entityById.set(sg.id, {
      id: sg.id,
      name: sg.name,
      meaning: sg.meaning ?? "concept",
      kind: "group",
      color,
      groupId: topGroupId,
      groupName: topGroupName,
      depth,
      aliases: sg.aliases ?? [],
      definition: sg.definition,
      studyQuestion: sg.studyQuestion,
      qa: normalizeQa(sg.qa, sg.studyQuestion),
      notes: sg.notes ?? [],
      sources: sg.sources ?? [],
      attachments: sg.attachments ?? [],
      visuals: sg.visuals ?? [],
      parentTags: sg.parentTags ?? [],
    });
    indexSubgroups(
      sg.subgroups,
      ids,
      names,
      depth + 1,
      topGroupId,
      topGroupName,
      color,
      pathMap,
      labelMap,
      entityById,
    );
  }
}

export function buildGraphModel(bundle: DatasetBundle): GraphModel {
  const { subject, concepts: conceptsFile, relationships: relFile, taxonomy: taxFile, learningPath, layout } =
    bundle;

  const groupLabels = new Map<string, string>();
  const subgroupPaths = new Map<string, Map<string, { ids: string[]; names: string[] }>>();
  const groupIndexById = new Map<string, number>();
  const groupColorById = uniqueGroupColors(subject.groups);
  const entityById = new Map<string, GraphEntity>();

  subject.groups.forEach((g: Group, idx: number) => {
    const color = groupColorById.get(g.id)!;
    groupIndexById.set(g.id, idx);
    groupLabels.set(g.id, g.name);
    entityById.set(g.id, {
      id: g.id,
      name: g.name,
      meaning: g.meaning ?? "concept",
      kind: "group",
      color,
      groupId: g.id,
      groupName: g.name,
      depth: 0,
      aliases: g.aliases ?? [],
      definition: g.definition,
      studyQuestion: g.studyQuestion,
      qa: normalizeQa(g.qa, g.studyQuestion),
      notes: g.notes ?? [],
      sources: g.sources ?? [],
      attachments: g.attachments ?? [],
      visuals: g.visuals ?? [],
      parentTags: g.parentTags ?? [],
    });
    const sgMap = new Map<string, { ids: string[]; names: string[] }>();
    indexSubgroups(
      g.subgroups,
      [g.id],
      [g.name],
      1,
      g.id,
      g.name,
      color,
      sgMap,
      groupLabels,
      entityById,
    );
    subgroupPaths.set(g.id, sgMap);
  });

  const concepts: ConceptView[] = conceptsFile.concepts.map((c) => {
    const groupIndex = groupIndexById.get(c.groupId) ?? -1;
    const groupName = groupLabels.get(c.groupId) ?? "Ungrouped";
    const color = groupColorById.get(c.groupId) ?? "#ffffff";
    const sgInfo = c.subgroupId
      ? subgroupPaths.get(c.groupId)?.get(c.subgroupId)
      : undefined;

    return {
      ...c,
      meaning: c.meaning ?? "concept",
      qa: normalizeQa(c.qa, c.studyQuestion),
      notes: c.notes ?? [],
      attachments: c.attachments ?? [],
      visuals: c.visuals ?? [],
      groupIndex,
      groupName,
      color,
      groupPathIds: sgInfo ? sgInfo.ids : c.groupId ? [c.groupId] : [],
      groupPathNames: sgInfo ? sgInfo.names : c.groupId ? [groupName] : [],
    };
  });

  const conceptById = new Map(concepts.map((c) => [c.id, c]));
  for (const c of concepts) {
    entityById.set(c.id, {
      id: c.id,
      name: c.name,
      meaning: c.meaning ?? "concept",
      kind: "concept",
      color: c.color,
      groupId: c.groupId,
      groupName: c.groupName,
      aliases: c.aliases,
      definition: c.definition,
      studyQuestion: c.studyQuestion,
      qa: c.qa,
      notes: c.notes,
      sources: c.sources,
      attachments: c.attachments,
      visuals: c.visuals,
      parentTags: c.parentTags,
    });
  }

  // Compute group centers & node coordinates
  const points = new Map<string, Point>();
  const cols = Math.max(1, Math.ceil(Math.sqrt(subject.groups.length)));
  const rows = Math.max(1, Math.ceil(subject.groups.length / cols));

  const groups: GroupView[] = subject.groups.map((g, idx) => {
    const groupConcepts = concepts.filter((c) => c.groupId === g.id);
    const hint = layout?.groups?.[g.id];
    const grid = hint?.grid ?? [idx % cols, Math.floor(idx / cols)];
    const cxOffset = (cols - 1) / 2;
    const cyOffset = (rows - 1) / 2;
    const center: Point = hint?.grid
      ? { x: (grid[0] - 1) * 1220, y: (grid[1] - 1) * 820 }
      : { x: (grid[0] - cxOffset) * 1240, y: (grid[1] - cyOffset) * 840 };

    const anchorId =
      hint?.anchorConceptId && conceptById.has(hint.anchorConceptId)
        ? hint.anchorConceptId
        : groupConcepts[0]?.id;

    // Position nodes within the group
    if (layout?.mode === "manual" && layout.positions) {
      for (const c of groupConcepts) {
        const pos = layout.positions[c.id];
        if (pos) points.set(c.id, pos);
      }
    }

    const unplaced = groupConcepts.filter((c) => !points.has(c.id));
    if (layout?.mode === "radial-groups") {
      // Group contents are packed from local origins in manualContainers.
      for (const c of unplaced) points.set(c.id, { x: 0, y: 0 });
    } else if (unplaced.length > 0) {
      const hasAnchor = anchorId && unplaced.some((c) => c.id === anchorId);
      if (hasAnchor && anchorId) {
        points.set(anchorId, center);
      }
      const ring = hasAnchor ? unplaced.filter((c) => c.id !== anchorId) : unplaced;
      const radiusX = ring.length > 12 ? 500 : 452;
      const radiusY = ring.length > 12 ? 310 : 271;
      ring.forEach((c, i) => {
        const angle = (i / Math.max(1, ring.length)) * Math.PI * 2 - Math.PI / 2;
        points.set(c.id, {
          x: center.x + radiusX * Math.cos(angle),
          y: center.y + radiusY * Math.sin(angle),
        });
      });
    }

    return {
      id: g.id,
      name: g.name,
      index: idx,
      color: groupColorById.get(g.id) ?? DEFAULT_PALETTE[0],
      concepts: groupConcepts,
      anchorConceptId: anchorId,
      center,
      width: 1174,
      height: 752,
    };
  });

  concepts.filter(c => !c.groupId).forEach((c, i) => {
    points.set(c.id, layout?.positions?.[c.id] ?? { x: i * 260, y: rows * 840 });
  });
  const groupById = new Map(groups.map((g) => [g.id, g]));

  // Build taxonomy DAG
  const baseCategories = new Map<string, string[]>();
  for (const cat of taxFile.categories) {
    baseCategories.set(cat.id, [...cat.parents]);
  }

  function buildTaxonomy(tagEdits: SubjectUserState["tagEdits"]): TaxonomyTree {
    const graph = new Map<string, string[]>();
    for (const [catId, parents] of baseCategories.entries()) {
      graph.set(catId, [...parents]);
    }
    for (const [catId, parents] of Object.entries(tagEdits.extraCategories)) {
      graph.set(catId, [...parents]);
    }

    const terms = new Map<string, string>();
    for (const c of concepts) {
      terms.set(c.id, c.name);
      const existing = graph.get(c.id) ?? [];
      graph.set(c.id, [...new Set([...existing, ...c.parentTags])]);
    }
    for (const entity of entityById.values()) {
      if (entity.kind !== "group" || entity.parentTags.length === 0) continue;
      const existing = graph.get(entity.id) ?? [];
      graph.set(entity.id, [...new Set([...existing, ...entity.parentTags])]);
    }

    function ancestors(root: string): string[] {
      const result = new Set<string>();
      const pending = [root];
      while (pending.length) {
        const current = pending.shift()!;
        for (const parent of graph.get(current) ?? []) {
          if (parent === root) continue;
          if (!result.has(parent)) {
            result.add(parent);
            pending.push(parent);
          }
        }
      }
      return [...result];
    }

    const tags: Record<string, string[]> = {};
    for (const entity of entityById.values()) {
      const override = tagEdits.terms[entity.id];
      const add = override?.add ?? [];
      const remove = override?.remove ?? [];
      const all = new Set([
        ...ancestors(entity.id),
        ...add.flatMap((t) => [t, ...ancestors(t)]),
      ]);
      tags[entity.id] = [...all].filter((t) => !remove.includes(t));
    }

    const options = [
      ...new Set([
        ...graph.keys(),
        ...Array.from(graph.values()).flat(),
        ...Object.values(tags).flat(),
      ]),
    ].sort();

    // The hierarchy also contains every concept and automatic fallback tags.
    const assigned = new Set(Object.values(tags).flat());
    const suggestionIds = options.filter((id) => {
      if (Object.hasOwn(tagEdits.extraCategories, id)) return true;
      if (!baseCategories.has(id) && !assigned.has(id)) return false;
      const fallback = /^(.*)-topics(?:-\d+)?$/.exec(id);
      return id !== subject.slug && entityById.get(id)?.kind !== "group" &&
        !(fallback && entityById.has(fallback[1]));
    });
    return { tags, terms, graph, options, suggestionIds, ancestors };
  }

  function matchesTag(tree: TaxonomyTree, conceptId: string, tag: string): boolean {
    if (!tag) return false;
    if (tag.startsWith("@")) {
      const groupOrSubgroupId = tag.slice(1);
      return conceptById.get(conceptId)?.groupPathIds.includes(groupOrSubgroupId) ?? false;
    }
    return tree.tags[conceptId]?.includes(tag) ?? false;
  }

  // Learning path view
  const learningPathView: LearningPathView | null = learningPath
    ? (() => {
        // Converted groups retain their original place if converted back.
        const chapters = learningPath.chapters
          .map(ch => ({ ...ch, conceptIds: ch.conceptIds.filter(id => conceptById.has(id)) }))
          .filter(ch => ch.conceptIds.length)
          .map((ch, chapterIndex) => ({
          ...ch,
          steps: ch.conceptIds.map((conceptId) => ({
            conceptId,
            chapterIndex,
            chapterId: ch.id,
          })),
        }));
        if (!chapters.length) return null;
        return {
          title: learningPath.title,
          completionPrompt: learningPath.completionPrompt,
          chapters,
          steps: chapters.flatMap((ch) => ch.steps),
        };
      })()
    : null;

  const defaultConceptId =
    (subject.defaultConceptId && conceptById.has(subject.defaultConceptId)
      ? subject.defaultConceptId
      : concepts[0]?.id) ?? "";

  const containers = manualContainers(bundle, points, groupColorById, {
    radialCenters: layout?.mode === "radial-groups" ? new Map(groups.map(g => [g.id, g.center])) : undefined,
  });
  for (const box of containers) {
    const group = groupById.get(box.id);
    if (group) Object.assign(group, { center: box.center, width: box.width, height: box.height });
  }

  const boundsById = new Map<string, NodeBounds>();
  for (const box of containers) {
    boundsById.set(box.id, {
      center: box.center,
      halfW: box.width / 2,
      halfH: box.height / 2,
    });
  }
  for (const [id, pt] of points.entries()) {
    boundsById.set(id, { center: pt, halfW: 111, halfH: 34 });
  }

  const questions = bundle.questions?.questions ?? [];
  const questionsByEntity = new Map<string, Question[]>();
  for (const q of questions) {
    for (const nodeId of q.nodeIds) {
      const list = questionsByEntity.get(nodeId) ?? [];
      list.push(q);
      questionsByEntity.set(nodeId, list);
    }
  }

  return {
    subject,
    groups,
    groupById,
    containers,
    concepts,
    conceptById,
    entityById,
    boundsById,
    relationships: relFile.relationships,
    questions,
    questionsForEntity: (entityId: string) => questionsByEntity.get(entityId) ?? [],
    points,
    defaultConceptId,
    learningPath: learningPathView,
    related: indexRelationships(relFile.relationships),
    groupLabel: (id: string) => groupLabels.get(id) ?? id,
    matchesTag,
    buildTaxonomy,
  };
}

/**
 * Applies ELK automatic compound layout when a dataset omits layout.json or
 * sets layout.mode === "auto". Datasets with "radial-groups" or "manual"
 * layouts keep their explicit spatial arrangement.
 */
export async function buildGraphModelWithLayout(
  bundle: DatasetBundle,
): Promise<GraphModel> {
  const base = buildGraphModel(bundle);
  const mode = bundle.layout?.mode ?? "auto";
  if (mode !== "auto") return base;

  const { computeAutoLayout } = await import("./autoLayout");
  const { points, containers: rawContainers } = await computeAutoLayout(bundle);
  const mergedPoints = new Map(base.points);
  for (const [id, pt] of points.entries()) {
    mergedPoints.set(id, pt);
  }

  const topBoxByGroupId = new Map(
    rawContainers.filter((c) => c.depth === 0).map((c) => [c.groupId, c]),
  );

  const groups = base.groups.map((g) => {
    const box = topBoxByGroupId.get(g.id);
    return box
      ? { ...g, center: box.center, width: box.width, height: box.height }
      : g;
  });

  const colorByGroupId = new Map(groups.map((g) => [g.id, g.color]));
  const containers: GroupContainer[] = rawContainers.map((c) => ({
    id: c.id,
    name: c.name,
    depth: c.depth,
    color: colorByGroupId.get(c.groupId) ?? DEFAULT_PALETTE[0],
    center: c.center,
    width: c.width,
    height: c.height,
  }));

  const boundsById = new Map<string, NodeBounds>();
  for (const box of containers) {
    boundsById.set(box.id, {
      center: box.center,
      halfW: box.width / 2,
      halfH: box.height / 2,
    });
  }
  for (const [id, pt] of mergedPoints.entries()) {
    boundsById.set(id, { center: pt, halfW: 111, halfH: 34 });
  }

  return {
    ...base,
    groups,
    groupById: new Map(groups.map((g) => [g.id, g])),
    containers,
    boundsById,
    points: mergedPoints,
  };
}

function indexRelationships(relationships: Relationship[]) {
  const relsByConcept = new Map<string, Relationship[]>();
  for (const rel of relationships) {
    const fromList = relsByConcept.get(rel.from) ?? [];
    fromList.push(rel);
    relsByConcept.set(rel.from, fromList);

    const toList = relsByConcept.get(rel.to) ?? [];
    toList.push(rel);
    relsByConcept.set(rel.to, toList);
  }

  return (conceptId: string) => relsByConcept.get(conceptId) ?? [];
}

export type ConnectionFilter = "all" | NodeMeaning;

/** True when a node's kind falls outside the chosen connection filter, so the map grays it out. */
export function outsideFilter(meaning: NodeMeaning | undefined, filter: ConnectionFilter): boolean {
  return filter !== "all" && meaning !== filter;
}

export function filterConnections(model: GraphModel, meaning: ConnectionFilter): GraphModel {
  if (meaning === "all") return model;
  const relationships = model.relationships.filter(({ from, to }) =>
    !outsideFilter(model.entityById.get(from)?.meaning, meaning) &&
    !outsideFilter(model.entityById.get(to)?.meaning, meaning)
  );
  return { ...model, relationships, related: indexRelationships(relationships) };
}
