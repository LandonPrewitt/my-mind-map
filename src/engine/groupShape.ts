import type { DatasetBundle, Group, Point } from "../schema";
import type { GraphModel, GroupContainer, NodeBounds } from "./graphModel";
import { gap, groupTree, NODE_SIZE, pack, padding, parentOf, pin, settleEdit } from "./spatial";

/** The part of a group's box that changes while its members or edges are dragged. */
export type BoxShape = Pick<GroupContainer, "center" | "width" | "height">;
type Tree = ReturnType<typeof groupTree>;

function depthOf(tree: Tree, id: string) {
  let depth = 0;
  for (let key = tree.get(id)?.parent; key; key = tree.get(key)?.parent) depth++;
  return depth;
}

/** `ids` and every group around them, innermost first. */
function outward(tree: Tree, ids: Iterable<string>) {
  const chain = new Set<string>();
  for (const id of ids)
    for (let key: string | undefined = id; key && tree.has(key); key = tree.get(key)!.parent) chain.add(key);
  return [...chain].sort((a, b) => depthOf(tree, b) - depthOf(tree, a));
}

const edgesOf = ({ center, width, height }: BoxShape) => ({
  left: center.x - width / 2, right: center.x + width / 2,
  top: center.y - height / 2, bottom: center.y + height / 2,
});
type Edges = ReturnType<typeof edgesOf>;
const boxOf = ({ left, right, top, bottom }: Edges): BoxShape =>
  ({ center: { x: (left + right) / 2, y: (top + bottom) / 2 }, width: right - left, height: bottom - top });
const shapeOf = (b: NodeBounds): BoxShape => ({ center: b.center, width: b.halfW * 2, height: b.halfH * 2 });

/** The boxes of everything directly inside a group. */
function partsOf(model: GraphModel, tree: Tree, id: string) {
  return [...model.boundsById].filter(([key]) => parentOf(model, key, tree) === id)
    .map(([key, bounds]) => ({ id: key, ...shapeOf(bounds) }));
}

/** The smallest box a group can have: its contents with their usual margins, or an empty group's box. */
function contentEdges(parts: BoxShape[], depth: number): Edges | undefined {
  if (!parts.length) return;
  const { top, pad } = padding(depth);
  const all = parts.map(edgesOf);
  return {
    left: Math.min(...all.map(e => e.left)) - pad, right: Math.max(...all.map(e => e.right)) + pad,
    top: Math.min(...all.map(e => e.top)) - top, bottom: Math.max(...all.map(e => e.bottom)) + pad,
  };
}

/** Boxes for `chain` (innermost first) around their members, starting from the ones in `changed`. */
function enclose(
  model: GraphModel, tree: Tree, chain: string[], changed: Map<string, BoxShape>,
  moving: ReadonlySet<string>, delta: Point,
) {
  for (const id of chain) {
    if (changed.has(id) || moving.has(id)) continue;
    const parts = partsOf(model, tree, id).map(part => changed.get(part.id) ??
      (moving.has(part.id) ? { ...part, center: { x: part.center.x + delta.x, y: part.center.y + delta.y } } : part));
    let edges = contentEdges(parts, depthOf(tree, id));
    const saved = model.boundsById.get(id);
    if (!edges || !saved) continue;
    if (tree.get(id)!.group.size) {
      const own = edgesOf(shapeOf(saved));
      edges = {
        left: Math.min(edges.left, own.left), right: Math.max(edges.right, own.right),
        top: Math.min(edges.top, own.top), bottom: Math.max(edges.bottom, own.bottom),
      };
    }
    changed.set(id, boxOf(edges));
  }
  return changed;
}

/** The groups that directly contain the dragged items, which are the ones a stretching drag reshapes. */
export function stretchedGroups(model: GraphModel, ids: string[]) {
  const tree = groupTree(model.subject.groups);
  return [...new Set(ids.map(id => parentOf(model, id, tree)).filter(Boolean))];
}

/** Every box that changes when the dragged items move by `delta` without leaving their groups. */
export function stretchBoxes(model: GraphModel, ids: string[], moving: ReadonlySet<string>, delta: Point) {
  const tree = groupTree(model.subject.groups);
  return enclose(model, tree, outward(tree, stretchedGroups(model, ids)), new Map(), moving, delta);
}

/** Marks the groups as arranged by hand, so adding or removing nodes no longer rearranges them. */
export function keepArrangement(bundle: DatasetBundle, ids: string[]): DatasetBundle {
  return editGroups(bundle, group => ids.includes(group.id) ? { ...group, arranged: true } : group);
}

/** Which sides of a box a resize handle moves: "n", "e", "s", "w", or two of them for a corner. */
export type ResizeSide = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";

/** The boxes after dragging one handle of a group by `delta`. Its contents always stay inside. */
export function resizeBoxes(model: GraphModel, id: string, side: ResizeSide, delta: Point) {
  const tree = groupTree(model.subject.groups);
  const box = edgesOf(shapeOf(model.boundsById.get(id)!));
  const depth = depthOf(tree, id);
  const content = contentEdges(partsOf(model, tree, id), depth);
  const { top, pad } = padding(depth);
  const minWidth = NODE_SIZE.width + 2 * pad, minHeight = NODE_SIZE.height + top + pad;
  if (side.includes("e")) box.right = Math.max(box.right + delta.x, content?.right ?? box.left + minWidth);
  if (side.includes("w")) box.left = Math.min(box.left + delta.x, content?.left ?? box.right - minWidth);
  if (side.includes("s")) box.bottom = Math.max(box.bottom + delta.y, content?.bottom ?? box.top + minHeight);
  if (side.includes("n")) box.top = Math.min(box.top + delta.y, content?.top ?? box.bottom - minHeight);
  return enclose(model, tree, outward(tree, [id]), new Map([[id, boxOf(box)]]), new Set(), { x: 0, y: 0 });
}

/** Saves the size a group was dragged to. A box back at its contents no longer has a size of its own. */
export function resizeGroup(bundle: DatasetBundle, model: GraphModel, id: string, side: ResizeSide, delta: Point) {
  const tree = groupTree(model.subject.groups);
  const box = resizeBoxes(model, id, side, delta).get(id)!;
  const content = contentEdges(partsOf(model, tree, id), depthOf(tree, id));
  const tight = content && Math.abs(content.right - content.left - box.width) < 0.5 &&
    Math.abs(content.bottom - content.top - box.height) < 0.5;
  const size = tight ? undefined : { width: box.width, height: box.height };
  const next = editGroups(pin(bundle, model), group => group.id === id ? { ...group, size } : group);
  next.layout = { ...next.layout!, positions: { ...next.layout!.positions, [id]: box.center } };
  return settleEdit(next, model, id);
}

function editGroups(bundle: DatasetBundle, edit: (group: Group) => Group): DatasetBundle {
  const visit = (groups: Group[]): Group[] => groups.map(group => {
    const next = edit(group);
    return next.subgroups ? { ...next, subgroups: visit(next.subgroups) } : next;
  });
  return { ...bundle, subject: { ...bundle.subject, groups: visit(bundle.subject.groups) } };
}

/** Top to bottom, then left to right among items that share a row. */
function readingOrder<T extends BoxShape>(items: T[]) {
  const rows: T[][] = [];
  for (const item of items.slice().sort((a, b) => edgesOf(a).top - edgesOf(b).top)) {
    const row = rows.at(-1);
    if (row && edgesOf(item).top - edgesOf(row[0]).top < NODE_SIZE.height / 2) row.push(item);
    else rows.push([item]);
  }
  return rows.flatMap(row => row.sort((a, b) => a.center.x - b.center.x));
}

type TidyBox = { width: number; height: number; place: (left: number, top: number) => void };

/** Works out a tight arrangement of a group and everything in it. `place` then writes it to `positions`. */
function tidy(
  model: GraphModel, tree: Tree, id: string, depth: number, positions: Record<string, Point>,
): TidyBox {
  const { top, pad } = padding(depth);
  const parts = readingOrder(partsOf(model, tree, id)).map(({ id: key }) => ({
    id: key,
    inner: tree.has(key) ? tidy(model, tree, key, depth + 1, positions) : undefined,
  }));
  const packed = parts.length ? pack(parts.map(({ id: key, inner }) => ({
    id: key, center: { x: 0, y: 0 }, width: inner?.width ?? NODE_SIZE.width, height: inner?.height ?? NODE_SIZE.height,
  })), depth, true) : undefined;
  const width = packed?.width ?? NODE_SIZE.width + 2 * pad, height = packed?.height ?? NODE_SIZE.height + top + pad;
  return {
    width, height,
    place(left, upper) {
      positions[id] = { x: left + width / 2, y: upper + height / 2 };
      for (const { id: key, inner } of parts) {
        const local = packed!.centers.get(key)!;
        const center = { x: left + pad + local.x, y: upper + top + local.y };
        if (inner) inner.place(center.x - inner.width / 2, center.y - inner.height / 2);
        else positions[key] = center;
      }
    },
  };
}

const shaped = (group: Group): boolean => !!group.arranged || !!group.size;
const shapedInside = (group: Group): boolean => shaped(group) || !!group.subgroups?.some(shapedInside);

/** Whether a group was arranged or sized by hand, or takes clearly more room than it needs. */
export function canCompact(model: GraphModel, id: string) {
  const tree = groupTree(model.subject.groups);
  const group = tree.get(id)?.group;
  const bounds = model.boundsById.get(id);
  if (!group || !bounds) return false;
  if (shapedInside(group)) return true;
  const { width, height } = tidy(model, tree, id, depthOf(tree, id), {});
  return bounds.halfW * bounds.halfH * 4 > width * height * 1.1;
}

/** Gathers a group's members, nested groups included, and forgets any hand-set sizes. The top-left corner stays. */
export function compactGroup(bundle: DatasetBundle, model: GraphModel, id: string): DatasetBundle {
  const tree = groupTree(model.subject.groups);
  const bounds = model.boundsById.get(id)!;
  const inside = new Set([id]);
  for (const [key, entry] of tree) if (inside.has(entry.parent)) inside.add(key);
  const next = editGroups(pin(bundle, model), group => {
    if (!inside.has(group.id)) return group;
    const { size: _size, arranged: _arranged, ...rest } = group;
    return rest;
  });
  const positions = { ...next.layout!.positions };
  tidy(model, tree, id, depthOf(tree, id), positions)
    .place(bounds.center.x - bounds.halfW, bounds.center.y - bounds.halfH);
  return settleEdit({ ...next, layout: { ...next.layout!, positions } }, model, id);
}

/** Room for one more node in a hand-shaped group: the first free spot in its box, or a new row under its contents. */
export function openSpot(model: GraphModel, id: string): Point | undefined {
  const tree = groupTree(model.subject.groups);
  const group = tree.get(id)?.group;
  const parts = partsOf(model, tree, id);
  if (!group || !shaped(group) || !parts.length) return;
  const { top, pad } = padding(depthOf(tree, id));
  const box = edgesOf(shapeOf(model.boundsById.get(id)!));
  const taken = parts.map(edgesOf);
  const { width, height } = NODE_SIZE;
  const xs = [box.left + pad, ...taken.map(e => e.right + gap)].sort((a, b) => a - b);
  const ys = [box.top + top, ...taken.map(e => e.top), ...taken.map(e => e.bottom + gap)].sort((a, b) => a - b);
  const slack = 1e-6;
  for (const y of ys) for (const x of xs) {
    if (x + width > box.right - pad + slack || y + height > box.bottom - pad + slack) continue;
    if (taken.every(e => x + width + gap <= e.left + slack || x >= e.right + gap - slack ||
      y + height + gap <= e.top + slack || y >= e.bottom + gap - slack))
      return { x: x + width / 2, y: y + height / 2 };
  }
  return {
    x: Math.min(...taken.map(e => e.left)) + width / 2,
    y: Math.max(...taken.map(e => e.bottom)) + gap + height / 2,
  };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixPoint = (a: Point, b: Point, t: number) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });

export function mixBox(a: BoxShape, b: BoxShape, t: number): BoxShape {
  return { center: mixPoint(a.center, b.center, t), width: mix(a.width, b.width, t), height: mix(a.height, b.height, t) };
}

/** `to`, with everything drawn part of the way (`t` from 0 to 1) from where `from` had it. */
export function blendModels(from: GraphModel, to: GraphModel, t: number): GraphModel {
  if (t >= 1) return to;
  const boundsById = new Map([...to.boundsById].map(([id, b]): [string, NodeBounds] => {
    const a = from.boundsById.get(id);
    return [id, a ? { center: mixPoint(a.center, b.center, t), halfW: mix(a.halfW, b.halfW, t), halfH: mix(a.halfH, b.halfH, t) } : b];
  }));
  return {
    ...to, boundsById,
    points: new Map([...to.points].map(([id, p]) => [id, boundsById.get(id)?.center ?? p])),
    containers: to.containers.map(box => ({ ...box, ...shapeOf(boundsById.get(box.id)!) })),
  };
}

/** Whether any group present in both has a different size. */
export function sizesDiffer(a: GraphModel, b: GraphModel) {
  return b.containers.some(box => {
    const old = a.boundsById.get(box.id);
    return !!old && a.entityById.get(box.id)?.kind === "group" &&
      (Math.abs(old.halfW * 2 - box.width) > 0.5 || Math.abs(old.halfH * 2 - box.height) > 0.5);
  });
}
