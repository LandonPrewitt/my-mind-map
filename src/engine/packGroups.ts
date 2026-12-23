import type { DatasetBundle, Point } from "../schema";
import type { GraphModel } from "./graphModel";
import { groupTree, pin } from "./spatial";

export type PackRect = { id: string; x: number; y: number; w: number; h: number };

/**
 * Packs rectangles (top-left x/y, width, height) tightly, `gap` apart, into a
 * bounding box close to `aspect` (width / height). Returns each rectangle's new
 * top-left corner, with the packed block centered on the original block's center.
 *
 * Skyline "bottom-left" packing: rectangles go tallest first (ties keep their
 * original reading order), each at the lowest spot along the filled outline. It
 * tries several bin widths and keeps the one that fits the target aspect best.
 */
export function packRects(rects: PackRect[], gap: number, aspect: number): Map<string, Point> {
  if (!rects.length) return new Map();
  const order = [...rects].sort((a, b) => b.h - a.h || a.y - b.y || a.x - b.x);
  const area = rects.reduce((sum, r) => sum + (r.w + gap) * (r.h + gap), 0);
  const widest = Math.max(...rects.map(r => r.w + gap));
  const ideal = Math.sqrt(area * aspect);
  let best: { score: number; area: number; spots: Map<string, Point>; w: number; h: number } | undefined;
  for (let f = 0.6; f <= 2.01; f += 0.05) {
    const packed = skyline(order, gap, Math.max(widest, ideal * f));
    // The view must fit the larger of the two sides at the target aspect.
    const score = Math.max(packed.w, packed.h * aspect);
    const used = packed.w * packed.h;
    if (!best || score < best.score - 1e-6 || (Math.abs(score - best.score) <= 1e-6 && used < best.area))
      best = { score, area: used, ...packed };
  }
  const x1 = Math.min(...rects.map(r => r.x)), x2 = Math.max(...rects.map(r => r.x + r.w));
  const y1 = Math.min(...rects.map(r => r.y)), y2 = Math.max(...rects.map(r => r.y + r.h));
  const left = (x1 + x2) / 2 - (best!.w - gap) / 2, top = (y1 + y2) / 2 - (best!.h - gap) / 2;
  return new Map([...best!.spots].map(([id, p]) => [id, { x: left + p.x, y: top + p.y }]));
}

function skyline(order: PackRect[], gap: number, width: number) {
  // The outline of the filled area: segments of [x, x + w) filled down to y.
  let line = [{ x: 0, w: width, y: 0 }];
  const spots = new Map<string, Point>();
  let used = 0, bottom = 0;
  for (const r of order) {
    const w = r.w + gap, h = r.h + gap;
    let pick: Point | undefined;
    for (const seg of line) {
      if (seg.x + w > width + 1e-6) break;
      const y = Math.max(...line.filter(s => s.x < seg.x + w && s.x + s.w > seg.x).map(s => s.y));
      if (!pick || y < pick.y) pick = { x: seg.x, y };
    }
    const { x, y } = pick ?? { x: 0, y: Math.max(...line.map(s => s.y)) };
    spots.set(r.id, { x, y });
    used = Math.max(used, x + w);
    bottom = Math.max(bottom, y + h);
    const end = x + w;
    line = [
      ...line.flatMap(s => {
        const parts = [];
        if (s.x < x) parts.push({ x: s.x, w: Math.min(s.w, x - s.x), y: s.y });
        if (s.x + s.w > end) parts.push({ x: Math.max(s.x, end), w: s.x + s.w - Math.max(s.x, end), y: s.y });
        return parts;
      }),
      { x, w, y: y + h },
    ].sort((a, b) => a.x - b.x);
  }
  return { spots, w: used, h: bottom };
}

/**
 * How far each map entity moves when the top-level groups (and any ungrouped
 * nodes) are packed together. Each top-level group moves as one rigid unit with
 * all its subgroups and nodes.
 */
export function packOffsets(model: GraphModel, aspect: number, gap = 48): Map<string, Point> {
  const tree = groupTree(model.subject.groups);
  const rootOf = (id: string) =>
    tree.get(id)?.root ?? (model.conceptById.get(id)?.groupId || id);
  const units: PackRect[] = [];
  for (const [id, b] of model.boundsById) {
    if (rootOf(id) !== id) continue;
    units.push({ id, x: b.center.x - b.halfW, y: b.center.y - b.halfH, w: b.halfW * 2, h: b.halfH * 2 });
  }
  const spots = packRects(units, gap, aspect);
  const unitShift = new Map(units.map(u => {
    const p = spots.get(u.id)!;
    return [u.id, { x: p.x - u.x, y: p.y - u.y }];
  }));
  const offsets = new Map<string, Point>();
  for (const id of model.boundsById.keys()) {
    const shift = unitShift.get(rootOf(id));
    if (shift) offsets.set(id, shift);
  }
  return offsets;
}

/** The model with every entity moved by `t` (0..1) of its offset. Data is unchanged. */
export function shiftModel(model: GraphModel, offsets: Map<string, Point>, t = 1): GraphModel {
  if (!t || !offsets.size) return model;
  const at = (id: string, p: Point) => {
    const o = offsets.get(id);
    return o ? { x: p.x + o.x * t, y: p.y + o.y * t } : p;
  };
  return {
    ...model,
    points: new Map([...model.points].map(([id, p]) => [id, at(id, p)])),
    containers: model.containers.map(b => ({ ...b, center: at(b.id, b.center) })),
    groups: model.groups.map(g => ({ ...g, center: at(g.id, g.center) })),
    boundsById: new Map([...model.boundsById].map(([id, b]) => [id, { ...b, center: at(id, b.center) }])),
  };
}

/**
 * Commits packed offsets into the bundle's manual layout positions so unpacking
 * leaves every group and node in its packed place.
 */
export function applyPackedLayoutToBundle(
  bundle: DatasetBundle,
  model: GraphModel,
  offsets: Map<string, Point>,
): DatasetBundle {
  return pin(bundle, shiftModel(model, offsets));
}
