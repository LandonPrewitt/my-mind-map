import type { Arrow, Category, Concept, DatasetBundle, Group, Point, Relationship } from "../schema";
import type { GraphModel } from "./graphModel";
import { arrowsOf, unusedArrowId, withArrows } from "./arrows";
import { groupTree, manualContainers, members, pin, settleEdit } from "./spatial";

export type NodeClipboard = {
  name: string;
  isGroup: boolean;
  id: string;
  group?: Group;
  concepts: Concept[];
  relationships: Relationship[];
  arrows: Arrow[];
  categories: Category[];
  positions: Record<string, Point>;
};

export function copyNode(bundle: DatasetBundle, model: GraphModel, id: string): NodeClipboard {
  const entity = model.entityById.get(id);
  if (!entity) throw new Error("The selected node no longer exists.");
  const ids = members(model, id);
  const group = groupTree(bundle.subject.groups).get(id)?.group;
  const concepts = bundle.concepts.concepts.filter(c => ids.has(c.id));
  const relationships = bundle.relationships.relationships.filter(r => ids.has(r.from) && ids.has(r.to));
  const arrows = arrowsOf(bundle).filter(a => ids.has(a.from) && ids.has(a.to));
  const positions = Object.fromEntries([...ids].map(key => [key, model.boundsById.get(key)!.center]));

  // A term outside the selection can still be a tag, without importing its node.
  const taxonomy = new Map(bundle.taxonomy.categories.map(c => [c.id, c]));
  const categories: Category[] = [];
  const pending = new Set<string>();
  for (const key of ids) {
    if (taxonomy.has(key)) pending.add(key);
    for (const tag of model.entityById.get(key)!.parentTags) pending.add(tag);
  }
  for (const tag of pending) {
    const category = taxonomy.get(tag);
    if (!category && ids.has(tag)) continue;
    categories.push(category ?? { id: tag, parents: [] });
    for (const parent of category?.parents ?? []) pending.add(parent);
  }
  return structuredClone({
    id, name: entity.name, isGroup: !!group, group: group && { ...group, color: entity.color },
    concepts, relationships, arrows, categories, positions,
  });
}

function unique(used: Set<string>, base: string, separator = "-") {
  const key = (s: string) => s.trim().toLowerCase();
  let value = base;
  for (let n = 2; used.has(key(value)); n++) value = base + separator + n;
  used.add(key(value));
  return value;
}

export function pasteNode(bundle: DatasetBundle, model: GraphModel, clip: NodeClipboard, point: Point) {
  const { group, concepts, relationships, arrows, categories, positions } = structuredClone(clip);
  const existing = new Map(bundle.taxonomy.categories.map(c => [c.id, c]));
  const used = new Set([...model.entityById.keys(), ...existing.keys()]);
  const ids = new Map(Object.keys(positions).map(key => [key, unique(used, key)]));
  const id = ids.get(clip.id)!;

  // Reuse equivalent categories only after resolving their parents.
  const incoming = new Map(categories.map(c => [c.id, c]));
  const added: Category[] = [];
  function resolve(key: string): string {
    const category = incoming.get(key);
    if (!category) return ids.get(key)!;
    incoming.delete(key);
    const parents = category.parents.map(resolve);
    const old = existing.get(key);
    if (!ids.has(key) && !model.entityById.has(key) && old && old.label === category.label &&
        old.parents.length === parents.length && parents.every(p => old.parents.includes(p))) {
      ids.set(key, key);
    } else {
      if (!ids.has(key)) ids.set(key, unique(used, key));
      added.push({ ...category, id: ids.get(key)!, parents });
    }
    return ids.get(key)!;
  }
  for (const key of incoming.keys()) resolve(key);

  const groups = group ? [group] : [];
  for (const entry of groupTree(groups).values()) {
    entry.group.id = resolve(entry.group.id);
    delete entry.group.sharedId; // A pasted node is an independent copy.
    if (entry.group.parentTags) entry.group.parentTags = entry.group.parentTags.map(resolve);
  }
  const names = new Set(model.concepts.map(c => c.name.trim().toLowerCase()));
  for (const c of concepts) {
    c.id = resolve(c.id);
    delete c.sharedId;
    c.name = unique(names, c.name, " ");
    c.groupId = group ? id : "";
    if (group && c.subgroupId && c.subgroupId !== clip.id) c.subgroupId = resolve(c.subgroupId);
    else delete c.subgroupId;
    c.parentTags = c.parentTags.map(resolve);
  }
  const links = new Set(model.relationships.map(r => r.id ?? ""));
  for (const r of relationships) {
    r.from = resolve(r.from);
    r.to = resolve(r.to);
    if (r.id) r.id = unique(links, r.id);
  }

  const arrowIds = new Set(arrowsOf(bundle).map(a => a.id));
  for (const a of arrows) {
    a.from = resolve(a.from);
    a.to = resolve(a.to);
    a.id = unusedArrowId(arrowIds);
    arrowIds.add(a.id);
  }

  const next = withArrows(pin(bundle, model), arrows.length ? [...arrowsOf(bundle), ...arrows] : arrowsOf(bundle));
  next.subject = { ...bundle.subject, groups: [...bundle.subject.groups, ...groups] };
  next.concepts = { concepts: [...bundle.concepts.concepts, ...concepts] };
  next.relationships = { relationships: [...bundle.relationships.relationships, ...relationships] };
  next.taxonomy = { categories: [...bundle.taxonomy.categories, ...added] };

  // Promotion changes group padding. Measure the detached tree before translating it.
  const points = new Map(Object.entries(positions).map(([key, p]) => [resolve(key), p]));
  const origin = group ? manualContainers({
    ...next, subject: { ...next.subject, groups }, concepts: { concepts },
    layout: { mode: "manual", positions: Object.fromEntries(points) },
  }, points, new Map())[0].center : points.get(id)!;
  for (const [key, p] of points) {
    next.layout!.positions![key] = { x: point.x + (p.x - origin.x), y: point.y + (p.y - origin.y) };
  }
  const settled = settleEdit(next, model, id);
  return { bundle: settled, id, center: settled.layout.positions[id] };
}
