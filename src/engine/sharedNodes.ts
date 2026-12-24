import { toSlug, type Concept, type DatasetBundle, type Subgroup } from "../schema";
import { markdownToPlainText } from "../lib/markdown";
import { groupTree } from "./spatial";

/**
 * A node used on several maps has the same `sharedId` on each one. Every map keeps its own
 * full copy, and the storage server copies edits to these fields between maps on save.
 * Position, color, parent, children and connections belong to each map.
 */
export const SHARED_FIELDS = [
  "name", "meaning", "aliases", "definition", "studyQuestion", "qa", "notes",
  "sources", "attachments", "visuals", "parentTags",
] as const;

type SharedField = (typeof SHARED_FIELDS)[number];
export type SharedContent = Partial<Pick<Concept, SharedField>> & { name: string };
type MapNode = Concept | Subgroup;

/** A node on one map that another map can reuse. */
export type NodeRef = { slug: string; id: string };

export type LibraryNode = {
  name: string;
  preview: string;
  /** Every map the node is on. Any of them can be used to link to it. */
  places: (NodeRef & { title: string })[];
};

/** Parents and children alike: every node on the map. */
export function allNodes(bundle: DatasetBundle): MapNode[] {
  return [
    ...bundle.concepts.concepts,
    ...[...groupTree(bundle.subject.groups).values()].map((entry) => entry.group),
  ];
}

const isEmpty = (value: unknown) =>
  value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

/** The shared fields without empty ones, which parents and children store differently. */
export function sharedContent(node: MapNode): SharedContent {
  const content: Record<string, unknown> = {};
  for (const field of SHARED_FIELDS) {
    const value = field === "meaning" ? node.meaning ?? "concept" : node[field];
    if (!isEmpty(value)) content[field] = value;
  }
  return structuredClone(content) as SharedContent;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function sameContent(a: SharedContent, b: SharedContent) {
  return SHARED_FIELDS.every((field) => same(a[field], b[field]));
}

export function sharedContents(bundle: DatasetBundle): Record<string, SharedContent> {
  return Object.fromEntries(
    allNodes(bundle).flatMap((node) => (node.sharedId ? [[node.sharedId, sharedContent(node)]] : [])),
  );
}

/**
 * Keep the fields this save changed since the map was opened and take the rest from disk, so
 * a map left open in a second window cannot undo edits made elsewhere.
 */
export function mergeContent(
  incoming: SharedContent,
  opened: SharedContent | undefined,
  current: SharedContent | undefined,
): SharedContent {
  if (!opened || !current) return incoming;
  const merged: Record<string, unknown> = {};
  for (const field of SHARED_FIELDS) {
    const value = same(incoming[field], opened[field]) ? current[field] : incoming[field];
    if (value !== undefined) merged[field] = value;
  }
  return merged as SharedContent;
}

/** Fill a node with shared content and mark it as that shared node. */
export function applySharedNode(
  bundle: DatasetBundle,
  nodeId: string,
  sharedId: string,
  content: SharedContent,
): DatasetBundle {
  const next = structuredClone(bundle);
  const concept = next.concepts.concepts.find((c) => c.id === nodeId);
  const node = concept ?? groupTree(next.subject.groups).get(nodeId)?.group;
  if (!node) return bundle;
  for (const field of SHARED_FIELDS) delete node[field as keyof MapNode];
  Object.assign(node, structuredClone(content), { sharedId });
  if (concept) {
    concept.aliases ??= [];
    concept.definition ??= "";
    concept.qa ??= [];
    concept.notes ??= [];
    concept.sources ??= [];
    concept.attachments ??= [];
    concept.parentTags ??= [];
  }
  // Tags are shared, but each map declares the ones it uses.
  if (node.parentTags) {
    node.parentTags = node.parentTags.filter((tag) => tag !== nodeId);
    const known = new Set([
      ...next.concepts.concepts.map((c) => c.id),
      ...next.taxonomy.categories.map((c) => c.id),
    ]);
    for (const tag of node.parentTags) {
      if (!known.has(tag)) next.taxonomy.categories.push({ id: tag, parents: [] });
    }
  }
  return next;
}

/** Copy content onto every node with this shared id; the same bundle when nothing differs. */
export function updateSharedNode(bundle: DatasetBundle, sharedId: string, content: SharedContent): DatasetBundle {
  let next = bundle;
  for (const node of allNodes(bundle)) {
    if (node.sharedId === sharedId && !sameContent(sharedContent(node), content))
      next = applySharedNode(next, node.id, sharedId, content);
  }
  return next;
}

/** Independent copies (cloned maps) must not change the original's nodes. */
export function withoutSharing(bundle: DatasetBundle): DatasetBundle {
  const next = structuredClone(bundle);
  for (const node of allNodes(next)) delete node.sharedId;
  return next;
}

/** A map opened before one of its nodes was reused elsewhere does not know the shared id yet. */
export function keepSharedIds(bundle: DatasetBundle, saved: DatasetBundle): DatasetBundle {
  const ids = new Map(allNodes(saved).map((node) => [node.id, node.sharedId]));
  if (!allNodes(bundle).some((node) => !node.sharedId && ids.get(node.id))) return bundle;
  const next = structuredClone(bundle);
  const used = new Set(allNodes(next).map((node) => node.sharedId));
  for (const node of allNodes(next)) {
    const id = ids.get(node.id);
    if (!node.sharedId && id && !used.has(id)) node.sharedId = id;
  }
  return next;
}

const key = (name: string) => name.trim().toLowerCase();

/** List every node once, with all the maps it is on. */
export function buildNodeLibrary(maps: DatasetBundle[]): LibraryNode[] {
  const library: LibraryNode[] = [];
  const shared = new Map<string, LibraryNode>();
  for (const map of maps) {
    for (const node of allNodes(map)) {
      // Nodes that were never named are only placeholders.
      if (/^new node( \d+)?$/i.test(node.name.trim())) continue;
      const place = { slug: map.subject.slug, id: node.id, title: map.subject.title };
      const known = node.sharedId ? shared.get(node.sharedId) : undefined;
      if (known) {
        known.places.push(place);
        continue;
      }
      const preview = markdownToPlainText(node.definition ?? "").replace(/\s+/g, " ").trim();
      const entry = { name: node.name, preview: preview.slice(0, 120), places: [place] };
      library.push(entry);
      if (node.sharedId) shared.set(node.sharedId, entry);
    }
  }
  return library.sort((a, b) => a.name.localeCompare(b.name));
}

/** Nodes from other maps whose name starts with the typed text, ignoring capitals. */
export function matchNodes(
  library: LibraryNode[],
  typed: string,
  here?: { slug: string; takenNames: string[] },
): LibraryNode[] {
  const query = key(typed);
  if (!query) return [];
  const taken = new Set(here?.takenNames.map(key));
  return library.filter((node) =>
    key(node.name).startsWith(query) &&
    !taken.has(key(node.name)) &&
    !node.places.some((place) => place.slug === here?.slug),
  );
}

export function isSlug(value: unknown): value is string {
  return typeof value === "string" && !!value && toSlug(value) === value;
}
