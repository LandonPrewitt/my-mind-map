import type { Concept, DatasetBundle, Group, Point } from "../schema";
import type { GraphModel, GroupContainer } from "./graphModel";
import { conceptToGroup, dissolveGroup } from "./mutations";

export function groupTree(groups: Group[]) {
  const index = new Map<string, { group: Group; parent: string; root: string }>();
  function visit(list: Group[], parent = "", root = "") {
    for (const group of list) {
      index.set(group.id, { group, parent, root: root || group.id });
      visit(group.subgroups ?? [], group.id, root || group.id);
    }
  }
  visit(groups);
  return index;
}

export function membership(groups: Group[], parent: string) {
  const groupId = groupTree(groups).get(parent)?.root ?? "";
  return { groupId, subgroupId: parent && parent !== groupId ? parent : undefined };
}

export function members(model: GraphModel, id: string) {
  const result = new Set([id]);
  for (const [key, entry] of groupTree(model.subject.groups)) {
    if (result.has(entry.parent)) result.add(key);
  }
  for (const c of model.concepts) {
    if (c.groupPathIds.includes(id)) result.add(c.id);
  }
  return result;
}

/** The group that directly contains a node or group, or "" on open canvas. */
export function parentOf(model: GraphModel, id: string, tree = groupTree(model.subject.groups)) {
  const concept = model.conceptById.get(id);
  return concept ? concept.subgroupId ?? concept.groupId : tree.get(id)?.parent ?? "";
}

/** Drops anything that already comes along inside another listed group, so nothing moves twice. */
export function outermost(model: GraphModel, ids: string[]) {
  const tree = groupTree(model.subject.groups);
  const listed = new Set(ids);
  return ids.filter(id => {
    for (let key = parentOf(model, id, tree); key; key = tree.get(key)?.parent ?? "")
      if (listed.has(key)) return false;
    return true;
  });
}

/**
 * The outermost nodes and groups with at least half their area inside the box dragged from `start` to `end`.
 * A box that starts inside a group never selects that group, only things in it or elsewhere.
 */
export function itemsInBox(model: GraphModel, start: Point, end: Point) {
  const covered = [...model.boundsById].filter(([id, { center, halfW, halfH }]) => {
    if (!model.conceptById.has(id) && Math.abs(start.x - center.x) <= halfW && Math.abs(start.y - center.y) <= halfH)
      return false;
    const w = Math.min(Math.max(start.x, end.x), center.x + halfW) - Math.max(Math.min(start.x, end.x), center.x - halfW);
    const h = Math.min(Math.max(start.y, end.y), center.y + halfH) - Math.max(Math.min(start.y, end.y), center.y - halfH);
    return w > 0 && h > 0 && w * h >= 2 * halfW * halfH;
  });
  return outermost(model, covered.map(([id]) => id));
}

/** Group and subgroup IDs that stay undimmed for the current highlighted items. */
export function litContainers(groups: Group[], litIds: Iterable<string>, selectedGroupId = "") {
  const tree = groupTree(groups);
  const lit = new Set<string>();
  const addAncestors = (id: string) => {
    for (let cur = id; cur && !lit.has(cur); cur = tree.get(cur)?.parent ?? "") lit.add(cur);
  };
  if (selectedGroupId && tree.has(selectedGroupId)) {
    lit.add(selectedGroupId);
    for (const [id, entry] of tree) {
      if (lit.has(entry.parent)) lit.add(id);
    }
    const parent = tree.get(selectedGroupId)?.parent;
    if (parent) addAncestors(parent);
  }
  for (const id of litIds) {
    if (tree.has(id)) addAncestors(id);
  }
  return lit;
}

export function dropTarget(model: GraphModel, moving: Set<string>, p: Point) {
  const concept = [...model.concepts].reverse().find(c => {
    if (moving.has(c.id)) return false;
    const b = model.boundsById.get(c.id);
    return !!b && Math.abs(b.center.x - p.x) <= b.halfW && Math.abs(b.center.y - p.y) <= b.halfH;
  });
  if (concept) return concept.id;
  const container = [...model.containers].reverse().find(box =>
    !moving.has(box.id) && Math.abs(box.center.x - p.x) <= box.width / 2 &&
    Math.abs(box.center.y - p.y) <= box.height / 2
  );
  return container?.id ?? "";
}

/** Returns the groups that lose their last item, and so turn into individual nodes, if `ids` move to `target`. */
export function willDissolveGroups(model: GraphModel, ids: string[], target: string): string[] {
  if (ids.some(id => members(model, id).has(target))) return [];
  const tree = groupTree(model.subject.groups);
  const leaving = new Set(ids);
  const parents = new Set(ids.map(id => parentOf(model, id, tree)));
  return [...parents].filter(parent => parent && parent !== target &&
    !tree.get(parent)?.group.subgroups?.some(g => !leaving.has(g.id)) &&
    !model.concepts.some(c => (c.subgroupId ?? c.groupId) === parent && !leaving.has(c.id)));
}

// Freeze automatic positions on the first spatial edit. Group centers provide
// a stable location when the last child leaves.
export function pin(bundle: DatasetBundle, model: GraphModel): DatasetBundle {
  const positions = Object.fromEntries([...model.boundsById].map(([id, b]) => [id, b.center]));
  return { ...bundle, layout: { ...bundle.layout, mode: "manual", positions } };
}

export function place(bundle: DatasetBundle, id: string, point: Point): DatasetBundle {
  return { ...bundle, layout: { ...bundle.layout, mode: "manual",
    positions: { ...bundle.layout?.positions, [id]: point } } };
}

export function placeNewNode(bundle: DatasetBundle, model: GraphModel, id: string, parent: string, point: Point) {
  // A first child uses the empty group's existing space.
  const box = model.containers.find(b => b.id === parent);
  const center = box && members(model, parent).size === 1
    ? { x: box.center.x, y: box.center.y - box.height / 2 + padding(box.depth).top + NODE_SIZE.height / 2 }
    : point;
  return settleEdit(place(bundle, id, center), model, id);
}

/** Moves one or more nodes and groups together. A null target leaves each of them in its own group. */
export function moveEntity(
  bundle: DatasetBundle, model: GraphModel, ids: string | string[], target: string | null, delta: Point,
) {
  const roots = outermost(model, [ids].flat());
  const moving = new Set(roots.flatMap(id => [...members(model, id)]));
  const tree = groupTree(bundle.subject.groups);
  const isConceptTarget = !!target && !tree.has(target)
    && bundle.concepts.concepts.some(c => c.id === target);
  if (target && (moving.has(target) || (!tree.has(target) && !isConceptTarget))) return bundle;
  const dissolving = target === null ? [] : willDissolveGroups(model, roots, target);
  let next = structuredClone(pin(bundle, model));
  if (isConceptTarget) {
    next = conceptToGroup(next, target);
  }
  const groups = next.subject.groups;
  for (const id of target === null ? [] : roots) {
    const entry = groupTree(groups).get(id);
    if (!entry || entry.parent === target) continue;
    const siblings = entry.parent ? groupTree(groups).get(entry.parent)!.group.subgroups! : groups;
    siblings.splice(siblings.indexOf(entry.group), 1);
    const destination = target ? (groupTree(groups).get(target)!.group.subgroups ??= []) : groups;
    destination.push(entry.group);
    if (target && next.layout?.groups) delete next.layout.groups[id];
  }
  const after = groupTree(groups);
  for (const c of next.concepts.concepts) {
    if (!moving.has(c.id)) continue;
    const parent = target !== null && roots.includes(c.id) ? target : c.subgroupId ?? c.groupId;
    c.groupId = after.get(parent)?.root ?? "";
    c.subgroupId = parent && parent !== c.groupId ? parent : undefined;
  }
  for (const [group, hint] of Object.entries(next.layout?.groups ?? {})) {
    if (hint.anchorConceptId && !next.concepts.concepts.some(c => c.id === hint.anchorConceptId && c.groupId === group))
      delete hint.anchorConceptId;
  }
  let effectiveDelta = delta;
  if (isConceptTarget) {
    const targetPos = model.boundsById.get(target)!.center;
    const boxes = roots.map(id => model.boundsById.get(id)!);
    const middle = (axis: "x" | "y", half: "halfW" | "halfH") =>
      (Math.min(...boxes.map(b => b.center[axis] - b[half])) + Math.max(...boxes.map(b => b.center[axis] + b[half]))) / 2;
    const targetDepth = model.conceptById.get(target)!.groupPathIds.length;
    const { top, pad } = padding(targetDepth);
    effectiveDelta = {
      x: targetPos.x - middle("x", "halfW"),
      y: targetPos.y + (top - pad) / 2 - middle("y", "halfH"),
    };
  }
  for (const key of moving) {
    const p = model.boundsById.get(key)!.center;
    next.layout!.positions![key] = { x: p.x + effectiveDelta.x, y: p.y + effectiveDelta.y };
  }
  for (const group of dissolving) next = dissolveGroup(next, group, true);
  return settleEdit(next, model, ...roots);
}

// Edited layouts are pinned. Save the resolved coordinates so the next
// move, reload and history replay start with the same geometry.
export function settleEdit(bundle: DatasetBundle, model: GraphModel, ...ids: string[]) {
  const positions = { ...bundle.layout!.positions };
  const tree = groupTree(bundle.subject.groups);
  const previousTree = groupTree(model.subject.groups);
  const compact = new Set<string>();
  const reshaped: string[] = [];
  for (const id of ids) {
    const previousGroup = previousTree.get(id);
    const old = model.conceptById.get(id);
    const current = bundle.concepts.concepts.find(c => c.id === id);
    const from = old ? old.subgroupId ?? old.groupId : previousGroup?.parent;
    const to = current ? current.subgroupId ?? current.groupId : tree.get(id)?.parent;
    if (from !== to || !!old !== !!current) {
      for (const parent of [from, to]) {
        const start = parent && !tree.has(parent) ? previousTree.get(parent)?.parent : parent;
        // A group shaped by hand, and those around it, keep their arrangement and only grow or shrink.
        let kept = false;
        for (let key = start; key; key = tree.get(key)?.parent) {
          const group = tree.get(key)?.group;
          kept ||= !!(group?.arranged || group?.size);
          if (kept) reshaped.push(key);
          else compact.add(key);
        }
      }
    }
    if (previousGroup && !tree.has(id)) reshaped.push(...(previousGroup.group.subgroups ?? []).map(g => g.id));
  }
  const points = new Map(Object.entries(positions));
  const boxes = manualContainers(bundle, points, new Map(), { edited: ids, compact, reshaped });
  for (const c of bundle.concepts.concepts) positions[c.id] = points.get(c.id)!;
  for (const box of boxes) positions[box.id] = box.center;
  // A hand-set size that no longer fits its contents grows with them.
  const sizes = new Map(boxes.map(({ id, width, height }) => [id, { width, height }]));
  function resized(groups: Group[]): Group[] {
    return groups.map(g => ({
      ...g,
      ...(g.size && { size: sizes.get(g.id)! }),
      ...(g.subgroups && { subgroups: resized(g.subgroups) }),
    }));
  }
  const grown = [...tree.values()].some(({ group: { id, size } }) =>
    size && Math.abs(size.width - sizes.get(id)!.width) + Math.abs(size.height - sizes.get(id)!.height) > 1e-6);
  return { ...bundle, layout: { ...bundle.layout!, positions },
    ...(grown && { subject: { ...bundle.subject, groups: resized(bundle.subject.groups) } }) };
}

export const NODE_SIZE = { width: 222, height: 68 };

export function padding(depth: number) {
  return {
    top: depth === 0 ? 62 : depth === 1 ? 42 : 34,
    pad: depth === 0 ? 22 : depth === 1 ? 16 : 12,
  };
}

type Item = { id: string; center: Point; width: number; height: number };
export const gap = 22;

// Compare actual padded footprints. Penalize long strips, but allow a
// narrower arrangement when that eliminates an otherwise empty row.
// With `inOrder`, stay close to the given order unless sorting by size fits much better.
export function pack(items: Item[], depth: number, inOrder = false) {
  const { top, pad } = padding(depth);
  let best = { score: Infinity, width: 0, height: 0, centers: new Map<string, Point>() };
  function consider(w: number, h: number, centers: Map<string, Point>, handicap = 1) {
    const width = w + pad * 2, height = h + top + pad;
    const aspect = Math.log(width / height / 1.45);
    const score = width * height * (1 + 0.34 * aspect ** 2) * handicap;
    if (score < best.score) best = { score, width, height, centers };
  }

  // Equal cards need only a column count. Center a short final row.
  const first = items[0];
  if (items.every(b => b.width === first.width && b.height === first.height)) {
    const dx = first.width + gap, dy = first.height + gap;
    for (let n = 1; n <= items.length; n++) {
      consider(n * dx - gap, Math.ceil(items.length / n) * dy - gap, new Map());
    }
    const columns = Math.round((best.width - 2 * pad + gap) / dx);
    items.forEach((item, i) => {
      const row = Math.floor(i / columns);
      const count = Math.min(columns, items.length - row * columns);
      best.centers.set(item.id, {
        x: (i % columns + (columns - count) / 2) * dx + item.width / 2,
        y: row * dy + item.height / 2,
      });
    });
    return best;
  }

  // Try shelves of different widths in both directions. Each free rectangle
  // can take smaller cards left beside or below a previously placed group.
  for (const transpose of [false, true]) {
    const blocks = items.map(b => ({
      id: b.id, w: (transpose ? b.height : b.width) + gap,
      h: (transpose ? b.width : b.height) + gap,
    }));
    const area = blocks.reduce((sum, b) => sum + b.w * b.h, 0);
    const widest = Math.max(...blocks.map(b => b.w));
    const ideal = Math.sqrt(area * (transpose ? 1 / 1.45 : 1.45));
    const widths = new Set([widest]);
    for (let i = 6; i <= 18; i++) widths.add(Math.max(widest, ideal * i / 10));
    for (const axis of inOrder ? ["given", "h", "w"] as const : ["h", "w"] as const) {
      if (axis !== "given") blocks.sort((a, b) => b[axis] - a[axis]);
      let sum = 0;
      for (const b of blocks.slice(0, 12)) {
        sum += b.w;
        widths.add(Math.max(widest, sum));
      }
      for (const limit of widths) {
        const free = [{ x: 0, y: 0, w: limit, h: Infinity }];
        const centers = new Map<string, Point>();
        let width = 0, height = 0;
        for (const { id, w, h } of blocks) {
          let index = free.length - 1;
          while (free[index].w < w || free[index].h < h) index--;
          const r = free[index];
          free.splice(index, 1);
          if (r.h > h) free.push({ x: r.x, y: r.y + h, w: r.w, h: r.h - h });
          if (r.w > w) free.push({ x: r.x + w, y: r.y, w: r.w - w, h });
          const x = r.x + (w - gap) / 2, y = r.y + (h - gap) / 2;
          centers.set(id, transpose ? { x: y, y: x } : { x, y });
          width = Math.max(width, r.x + w - gap);
          height = Math.max(height, r.y + h - gap);
        }
        consider(transpose ? height : width, transpose ? width : height, centers,
          !inOrder ? 1 : axis !== "given" ? 1.25 : transpose ? 1.1 : 1);
      }
    }
  }
  return best;
}

type Obstacle = { x1: number; x2: number; y1: number; y2: number };

// The closest clear point is on the original column or a rectangle edge.
// Sweep blocked vertical intervals for each candidate, nearest columns first.
function nearestClearPoint(origin: Point, obstacles: Obstacle[]) {
  // Applying a fractional drag and its packing offset can round a point
  // just inside an edge. Treat that as touching on subsequent reloads.
  const epsilon = 1e-7;
  if (!obstacles.some(b => origin.x > b.x1 + epsilon && origin.x < b.x2 - epsilon &&
    origin.y > b.y1 + epsilon && origin.y < b.y2 - epsilon))
    return origin;
  const columns = new Set([origin.x, ...obstacles.flatMap(b => [b.x1, b.x2])]);
  const byTop = obstacles.slice().sort((a, b) => a.y1 - b.y1);
  const byBottom = obstacles.slice().sort((a, b) => b.y2 - a.y2);
  let best: Point | undefined;
  let distance = Infinity;
  const dx = (x: number) => Math.abs(x - origin.x);
  for (const x of [...columns].filter(Number.isFinite).sort((a, b) => dx(a) - dx(b))) {
    if (dx(x) >= distance) break;
    let top = origin.y, bottom = origin.y;
    for (const b of byTop)
      if (x > b.x1 && x < b.x2 && bottom > b.y1 && bottom < b.y2) bottom = b.y2;
    for (const b of byBottom)
      if (x > b.x1 && x < b.x2 && top > b.y1 && top < b.y2) top = b.y1;
    const y = origin.y - top < bottom - origin.y ? top : bottom;
    const candidate = Math.hypot(dx(x), y - origin.y);
    if (candidate < distance) {
      distance = candidate;
      best = { x, y };
    }
  }
  return best;
}

// Resolve siblings before measuring their parent. Once each parent encloses
// its children, separating the roots also separates every pair of branches.
export function manualContainers(
  bundle: DatasetBundle, points: Map<string, Point>, colors: Map<string, string>,
  placement?: { radialCenters?: Map<string, Point>; edited?: string[]; compact?: Set<string>;
    /** Groups whose box changes without rearranging what is inside. */ reshaped?: string[] },
) {
  const shifts = new Map<string, Point>();
  const edited = new Set(placement?.compact);
  for (const id of placement?.reshaped ?? []) edited.add(id);
  const own = new Set(placement?.edited);
  const tree = groupTree(bundle.subject.groups);
  for (const key of own) {
    const c = bundle.concepts.concepts.find(c => c.id === key);
    for (let id = c?.subgroupId ?? c?.groupId ?? key; id; id = tree.get(id)?.parent ?? "")
      edited.add(id);
  }

  function separate(groups: GroupContainer[], concepts: Item[]) {
    // Keep direct concept positions and unaffected siblings fixed first.
    const placed = concepts.filter(b => !own.has(b.id));
    const moving = groups.slice().sort((a, b) => Number(edited.has(a.id)) - Number(edited.has(b.id)));
    for (const box of [...moving, ...concepts.filter(b => own.has(b.id))]) {
      const obstacles = placed.map(b => {
        const space = "depth" in b || "depth" in box ? gap : 0;
        const x = (b.width + box.width) / 2 + space;
        const y = (b.height + box.height) / 2 + space;
        return { x1: b.center.x - x, x2: b.center.x + x, y1: b.center.y - y, y2: b.center.y + y };
      });
      const center = nearestClearPoint(box.center, obstacles)!;
      shifts.set(box.id, { x: center.x - box.center.x, y: center.y - box.center.y });
      placed.push({ ...box, center });
    }
    return placed;
  }

  const boxes: GroupContainer[] = [];
  const direct = new Map<string, Concept[]>();
  for (const c of bundle.concepts.concepts) {
    const key = c.subgroupId ?? c.groupId;
    const list = direct.get(key) ?? [];
    list.push(c);
    direct.set(key, list);
  }
  function chips(id: string) {
    return (direct.get(id) ?? []).map(c => ({
      id: c.id, center: points.get(c.id)!, ...NODE_SIZE,
    }));
  }
  function boxFor(group: Group, depth: number, color: string): GroupContainer {
    const children = (group.subgroups ?? []).map(g => boxFor(g, depth + 1, color));
    const concepts = chips(group.id);
    let parts = [...children, ...concepts];
    const radial = placement?.radialCenters;
    if (parts.length && (radial || (placement?.compact?.has(group.id) && parts.length > 1))) {
      const layout = pack(parts, depth);
      const origin = radial?.get(group.id) ?? points.get(group.id) ?? { x: 0, y: 0 };
      const { top, pad } = padding(depth);
      let left = origin.x - layout.width / 2 + pad;
      let upper = origin.y - layout.height / 2 + top;
      // At an ancestor, anchor a stationary sibling while fitting the
      // changed branch alongside it. All subtrees translate as units.
      const anchor = !radial && parts.some(b => edited.has(b.id) && !own.has(b.id))
        ? parts.find(b => !edited.has(b.id) && !own.has(b.id)) : undefined;
      if (anchor) {
        const local = layout.centers.get(anchor.id)!;
        // Reflect the packing to keep the anchor on its original side.
        const w = layout.width - 2 * pad, h = layout.height - top - pad;
        const flipX = (anchor.center.x - origin.x) * (local.x - w / 2) < 0;
        const flipY = (anchor.center.y - origin.y) * (local.y - h / 2) < 0;
        for (const point of layout.centers.values()) {
          if (flipX) point.x = w - point.x;
          if (flipY) point.y = h - point.y;
        }
        left = anchor.center.x - local.x;
        upper = anchor.center.y - local.y;
      }
      for (const part of parts) {
        const local = layout.centers.get(part.id)!;
        shifts.set(part.id, { x: left + local.x - part.center.x, y: upper + local.y - part.center.y });
      }
      const center = { x: left - pad + layout.width / 2, y: upper - top + layout.height / 2 };
      const box = { id: group.id, name: group.name, depth, color, center,
        width: layout.width, height: layout.height };
      boxes.push(box);
      return box;
    }
    if (placement) parts = separate(children, concepts);
    const { top, pad } = padding(depth);
    let center = radial?.get(group.id) ?? bundle.layout?.positions?.[group.id] ?? { x: boxes.length * 320, y: 0 };
    let width = NODE_SIZE.width + 2 * pad, height = NODE_SIZE.height + top + pad;
    // The size a person gave the box counts as one more thing it has to hold.
    const handSet = group.size && !radial ? { center, ...group.size } : undefined;
    if (handSet && !parts.length) ({ width, height } = handSet);
    if (parts.length) {
      const left = Math.min(...parts.map(p => p.center.x - p.width / 2 - pad), handSet ? handSet.center.x - handSet.width / 2 : Infinity);
      const right = Math.max(...parts.map(p => p.center.x + p.width / 2 + pad), handSet ? handSet.center.x + handSet.width / 2 : -Infinity);
      const upper = Math.min(...parts.map(p => p.center.y - p.height / 2 - top), handSet ? handSet.center.y - handSet.height / 2 : Infinity);
      const lower = Math.max(...parts.map(p => p.center.y + p.height / 2 + pad), handSet ? handSet.center.y + handSet.height / 2 : -Infinity);
      center = { x: (left + right) / 2, y: (upper + lower) / 2 };
      width = right - left;
      height = lower - upper;
    }
    const box = { id: group.id, name: group.name, depth, color, center, width, height };
    boxes.push(box);
    return box;
  }
  const roots = bundle.subject.groups.map(g => boxFor(g, 0, colors.get(g.id)!));
  if (placement) separate(roots, chips(""));

  // Descendants inherit each translation exactly once, without mutating saved points.
  const byId = new Map(boxes.map(b => [b.id, b]));
  for (const [id, { parent }] of tree) {
    const delta = shifts.get(id) ?? { x: 0, y: 0 };
    const inherited = shifts.get(parent) ?? { x: 0, y: 0 };
    const box = byId.get(id)!;
    const total = { x: delta.x + inherited.x, y: delta.y + inherited.y };
    box.center = { x: box.center.x + total.x, y: box.center.y + total.y };
    shifts.set(id, total);
  }
  for (const c of bundle.concepts.concepts) {
    const shift = shifts.get(c.subgroupId ?? c.groupId);
    const own = shifts.get(c.id);
    if (!shift && !own) continue;
    const p = points.get(c.id)!;
    points.set(c.id, { x: p.x + (own?.x ?? 0) + (shift?.x ?? 0), y: p.y + (own?.y ?? 0) + (shift?.y ?? 0) });
  }
  return boxes.sort((a, b) => a.depth - b.depth);
}
