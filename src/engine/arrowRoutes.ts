import type { Arrow, Point } from "../schema";
import type { NodeBounds } from "./graphModel";

type Side = "left" | "right" | "top" | "bottom";
/** Where an arrow meets a box, and which way the line leaves it. */
type End = Point & { nx: number; ny: number };
export type ArrowRoute = {
  start: End;
  end: End;
  /** Both ends leave the same side, because the boxes are too close to draw between them. */
  loop: boolean;
  length: number;
  middle: Point;
};
/** A node or group as arrows see it. The edge of a group is free space, so a short arrow may reach over it. */
export type ArrowBox = NodeBounds & { isGroup?: boolean };
export type ArrowEnds = Pick<Arrow, "id" | "from" | "to" | "thickness" | "shape">;

const NORMAL: Record<Side, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const OPPOSITE: Record<Side, Side> = { left: "right", right: "left", top: "bottom", bottom: "top" };
const SIDES = Object.keys(NORMAL) as Side[];
/** Less room than this between two boxes and the arrow goes around instead. */
const TIGHT = 14;
/** Two boxes this close at the corners get a rounded corner instead of a squeezed S. */
const CORNER = 70;
/** Groups often sit almost side by side. An arrow between them is at least this long... */
const SHORTEST = 68;
/** ...as long as it reaches no further into a group than this, to stay clear of what is inside. */
const REACH = 24;

const contains = (outer: NodeBounds, inner: NodeBounds) =>
  Math.abs(outer.center.x - inner.center.x) + inner.halfW <= outer.halfW &&
  Math.abs(outer.center.y - inner.center.y) + inner.halfH <= outer.halfH;

function sideAt(box: NodeBounds, side: Side) {
  const [nx, ny] = NORMAL[side];
  return nx ? box.center.x + nx * box.halfW : box.center.y + ny * box.halfH;
}

/** The sides two boxes connect through. `inside` marks an end on the inner edge of a group around the other box. */
export function pickSides(from: NodeBounds, to: NodeBounds): {
  start: Side; end: Side; inside?: "start" | "end"; loop?: boolean;
} {
  const outer = contains(from, to) ? "start" : contains(to, from) ? "end" : undefined;
  if (outer) {
    const [around, item] = outer === "start" ? [from, to] : [to, from];
    // The nearest edge with enough room to see the arrow.
    const cost = (side: Side) => {
      const room = Math.abs(sideAt(around, side) - sideAt(item, side));
      return room >= 36 ? room : 36 + (36 - room) * 2;
    };
    const side = SIDES.reduce((best, next) => cost(next) < cost(best) ? next : best);
    return { start: side, end: side, inside: outer };
  }
  const dx = to.center.x - from.center.x, dy = to.center.y - from.center.y;
  const gapX = Math.abs(dx) - from.halfW - to.halfW, gapY = Math.abs(dy) - from.halfH - to.halfH;
  const across: Side = dx < 0 ? "left" : "right", down: Side = dy < 0 ? "top" : "bottom";
  if (Math.max(gapX, gapY) < TIGHT) {
    const side: Side = gapY >= gapX ? "right" : "bottom";
    return { start: side, end: side, loop: true };
  }
  // Barely overlapping counts as a corner too.
  const slack = (half: number) => -Math.min(40, half * 0.35);
  if (gapX > slack(Math.min(from.halfW, to.halfW)) && gapY > slack(Math.min(from.halfH, to.halfH)) && Math.max(gapX, gapY) < CORNER) return { start: down, end: OPPOSITE[across] };
  const start = gapX >= gapY ? across : down;
  return { start, end: OPPOSITE[start] };
}

/** Which way the arrow heads overall, in degrees clockwise from right, in quarter turns. */
export function forwardAngle(from: NodeBounds, to: NodeBounds) {
  const { start, end, inside, loop } = pickSides(from, to);
  const side = loop ? (start === "right" ? (to.center.y < from.center.y ? "top" : "bottom")
    : to.center.x < from.center.x ? "left" : "right") : inside === "end" ? start : OPPOSITE[end];
  return { right: 0, bottom: 90, left: 180, top: 270 }[side];
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Turns both ends so the line runs straight from one to the other. */
function straighten(start: End, end: End) {
  const dx = end.x - start.x, dy = end.y - start.y, length = Math.hypot(dx, dy);
  if (!length) return;
  [start.nx, start.ny] = [dx / length, dy / length];
  [end.nx, end.ny] = [-start.nx || 0, -start.ny || 0];
}

/** Two ends right across from each other would make a straight line, so a curve bows to one side: -1 or 1. */
function bow(start: End, end: End, side: number) {
  const across = !!start.nx;
  const distance = Math.abs(across ? end.x - start.x : end.y - start.y);
  const offset = Math.abs(across ? end.y - start.y : end.x - start.x);
  // Fades out as the ends move apart sideways, and between boxes that are close together.
  const amount = Math.min(0.24, 90 / distance) * clamp((distance - 60) / 120, 0, 1) * clamp(1 - offset / 60, 0, 1) * side;
  if (!amount) return;
  const scale = Math.hypot(1, amount);
  for (const at of [start, end]) {
    if (across) at.ny = amount;
    else at.nx = amount;
    at.nx /= scale;
    at.ny /= scale;
  }
}

/** Where along a side the arrow would like to sit: straight across from the other box when it can. */
function aimAlong(own: NodeBounds, other: NodeBounds, side: Side, otherSide: Side) {
  const vertical = !!NORMAL[side][0];
  const [axis, half] = vertical ? ["y", "halfH"] as const : ["x", "halfW"] as const;
  const corner = !!NORMAL[side][0] !== !!NORMAL[otherSide][0];
  if (corner) {
    // Keep some distance from the corner between the two boxes, so there is room to turn.
    const edge = sideAt(other, otherSide);
    return own.center[axis] < edge ? Math.min(own.center[axis], edge - 90) : Math.max(own.center[axis], edge + 90);
  }
  const low = Math.max(own.center[axis] - own[half], other.center[axis] - other[half]);
  const high = Math.min(own.center[axis] + own[half], other.center[axis] + other[half]);
  return low < high ? (low + high) / 2 : other.center[axis];
}

/** Moves values apart by at least `spacing`, changing them as little as possible, within the limits. */
export function spread(values: number[], spacing: number[], low: number, high: number): number[] {
  const offsets: number[] = [];
  let total = 0;
  spacing.forEach((space, i) => { total += i ? (spacing[i - 1] + space) / 2 : 0; offsets.push(total); });
  const fit = total > high - low ? (high - low) / total : 1;
  // Without the spacing, values that are too close are out of order. Averaging them in blocks sorts them.
  const blocks: { sum: number; count: number }[] = [];
  values.forEach((value, i) => {
    let block = { sum: value - offsets[i] * fit, count: 1 };
    while (blocks.length && blocks.at(-1)!.sum / blocks.at(-1)!.count > block.sum / block.count) {
      const last = blocks.pop()!;
      block = { sum: last.sum + block.sum, count: last.count + block.count };
    }
    blocks.push(block);
  });
  return blocks.flatMap(({ sum, count }) => Array<number>(count).fill(clamp(sum / count, low, high - total * fit)))
    .map((value, i) => value + offsets[i] * fit);
}

type Curve = [Point, Point, Point, Point];

/** A curve that leaves both ends straight out of the box, starting `a` and `b` away from it. */
function curveBetween({ start, end, loop }: Pick<ArrowRoute, "start" | "end" | "loop">, a = 0, b = 0): Curve {
  const p = { x: start.x + start.nx * a, y: start.y + start.ny * a };
  const q = { x: end.x + end.nx * b, y: end.y + end.ny * b };
  const dx = q.x - p.x, dy = q.y - p.y;
  const reach = (nx: number, ny: number) => loop
    ? 46 + Math.hypot(dx, dy) * 0.25
    : Math.abs(dx * nx + dy * ny) * (start.nx && end.nx || start.ny && end.ny ? 0.5 : 0.56);
  const u = reach(start.nx, start.ny), v = reach(end.nx, end.ny);
  return [p, { x: p.x + start.nx * u, y: p.y + start.ny * u }, { x: q.x + end.nx * v, y: q.y + end.ny * v }, q];
}

function pointAt([a, b, c, d]: Curve, t: number): Point {
  const s = 1 - t;
  const mix = (axis: "x" | "y") =>
    s * s * s * a[axis] + 3 * s * s * t * b[axis] + 3 * s * t * t * c[axis] + t * t * t * d[axis];
  return { x: mix("x"), y: mix("y") };
}

function lengthOf(curve: Curve) {
  let length = 0, last = curve[0];
  for (let i = 1; i <= 16; i++) {
    const next = pointAt(curve, i / 16);
    length += Math.hypot(next.x - last.x, next.y - last.y);
    last = next;
  }
  return length;
}

/**
 * Routes every arrow at once, so the ones sharing a side of a box spread out along it.
 * Arrows with an end that has no box are left out.
 */
export function routeArrows(arrows: readonly ArrowEnds[], boxes: ReadonlyMap<string, ArrowBox>) {
  type Slot = { arrow: number; at: "start" | "end"; box: NodeBounds; side: Side; aim: number; space: number };
  const shared = new Map<string, Slot[]>();
  const sides = arrows.map(({ from, to, thickness }, arrow) => {
    const a = boxes.get(from), b = boxes.get(to);
    if (!a || !b || from === to) return;
    const picked = pickSides(a, b);
    const add = (at: "start" | "end", id: string, box: NodeBounds, other: NodeBounds) => {
      const side = picked[at];
      const key = `${id}|${side}|${picked.inside === at}`;
      const aim = aimAlong(box, other, side, picked[at === "start" ? "end" : "start"]);
      const slot = { arrow, at, box, side, aim, space: thickness * 2.6 + 8 };
      shared.set(key, [...(shared.get(key) ?? []), slot]);
    };
    add("start", from, a, b);
    add("end", to, b, a);
    return picked;
  });

  const ends = arrows.map(() => ({ shift: 0 }) as { start: End; end: End; shift: number });
  for (const slots of shared.values()) {
    slots.sort((a, b) => a.aim - b.aim || a.arrow - b.arrow);
    const { box, side } = slots[0];
    const [nx, ny] = NORMAL[side];
    const [middle, half] = nx ? [box.center.y, box.halfH] : [box.center.x, box.halfW];
    // Stay clear of the rounded corners.
    const room = half - Math.min(half * 0.45, 30);
    const aims = slots.map((slot) => clamp(slot.aim, middle - room, middle + room));
    const places = spread(aims, slots.map((slot) => slot.space), middle - room, middle + room);
    slots.forEach(({ arrow, at }, i) => {
      const turn = sides[arrow]!.inside === at ? -1 : 1;
      ends[arrow].shift += places[i] - aims[i];
      ends[arrow][at] = {
        x: nx ? sideAt(box, side) : places[i], y: nx ? places[i] : sideAt(box, side),
        nx: nx * turn || 0, ny: ny * turn || 0,
      };
    });
  }

  const routes = new Map<string, ArrowRoute>();
  arrows.forEach(({ id, from, to, shape }, i) => {
    const picked = sides[i];
    if (!picked) return;
    const { start, end, shift } = ends[i];
    const facing = !picked.loop && !picked.inside && picked.end === OPPOSITE[picked.start];
    if (facing) {
      const room = Math.abs(start.nx ? end.x - start.x : end.y - start.y);
      const reach = clamp((SHORTEST - room) / 2, 0, REACH);
      for (const [at, box] of [[start, boxes.get(from)], [end, boxes.get(to)]] as const) {
        if (!box?.isGroup) continue;
        at.x -= at.nx * reach;
        at.y -= at.ny * reach;
      }
    }
    // Boxes without room between them always get a curve, which goes around.
    if (shape === "straight" && !picked.loop) straighten(start, end);
    // Arrows moved apart on a side bow away from each other.
    else if (facing) bow(start, end, shift > 0.5 ? 1 : -1);
    const line = { start, end, loop: !!picked.loop };
    const curve = curveBetween(line);
    routes.set(id, { ...line, length: lengthOf(curve), middle: pointAt(curve, 0.5) });
  });
  return routes;
}

/** Below this zoom an arrow keeps its size on screen, so it still stands out on a map seen from far away. */
const FAR = 0.45;
export function shownThickness(thickness: number, zoom: number) {
  return thickness * clamp(FAR / zoom, 1, 3.5);
}

const n = (value: number) => +value.toFixed(2);

/** The outlines to draw for a route: one line, and a head for each end that points somewhere. */
export function arrowShape(route: ArrowRoute, { direction, line, thickness }: Pick<Arrow, "direction" | "line" | "thickness">) {
  const atEnd = direction === "forward" || direction === "both";
  const atStart = direction === "backward" || direction === "both";
  const gap = Math.min(5, route.length * 0.12);
  const length = route.length - gap * 2;
  // Short arrows get smaller, so a line always shows behind the head.
  const both = atEnd && atStart;
  const width = Math.min(thickness, length * (both ? 0.22 : 0.36));
  const head = Math.min(width * 2.8 + 4, length * (both ? 0.4 : 0.6));
  const wing = width * 1.6 + 3;
  const soft = width * 0.4;
  const dotted = line === "dotted";
  // A solid line runs into the head, hidden behind it. Dots stop before it.
  const inset = (pointed: boolean) => gap + (pointed ? head + width * (dotted ? 0.75 : -0.6) : width / 2);
  const curve = curveBetween(route, inset(atStart), inset(atEnd));
  const [p, u, v, q] = curve;

  function tip({ x, y, nx, ny }: End) {
    // The corners are rounded by an outline, which adds to the size.
    const point = gap + soft, base = gap + head - soft / 2, side = wing - soft / 2;
    const at = (out: number, across: number) => `${n(x + nx * out - ny * across)} ${n(y + ny * out + nx * across)}`;
    return `M${at(point, 0)}L${at(base, side)}L${at(base, -side)}Z`;
  }
  const dots = dotted ? Math.max(1, Math.round(lengthOf(curve) / (width * 1.9))) : 0;
  return {
    line: `M${n(p.x)} ${n(p.y)}C${n(u.x)} ${n(u.y)} ${n(v.x)} ${n(v.y)} ${n(q.x)} ${n(q.y)}`,
    heads: (atEnd ? tip(route.end) : "") + (atStart ? tip(route.start) : ""),
    width: n(width),
    /** Rounds the corners of the heads. */
    soft: n(soft),
    /** How many gaps between dots fit evenly along the line; 0 for a solid line. */
    dots,
  };
}
