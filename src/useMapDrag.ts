import { useRef, useState, type PointerEvent } from "react";
import type { DatasetBundle, Point } from "./schema";
import type { GraphModel } from "./engine/graphModel";
import { dropTarget, itemsInBox, members, moveEntity, parentOf, willDissolveGroups } from "./engine/spatial";
import { snapGroupDrag, type AlignmentGuide } from "./engine/snap";

type Camera = Point & { k: number };
type Gesture = {
  pointer: number;
  start: Point;
  cam: Camera;
  moved: boolean;
  /** Where on the map a selection box starts. */
  corner?: Point;
  id?: string;
  /** Everything picked up with `id`: the whole selection, or just that item. */
  ids: string[];
  moving: Set<string>;
};
export type DragConversion = { grouped?: string; dissolved: string[] };
type Preview = {
  moving: Set<string>;
  delta: Point;
  target: string;
  targetIsConcept: boolean;
  dissolving: string[];
  /** How many selected items move while keeping their groups; 0 when they join `target`. */
  staying: number;
  guides: AlignmentGuide[];
};
type Event = PointerEvent<SVGSVGElement>;

export function zoomAt(cam: Camera, factor: number, from: Point, to: Point, fitScale: number): Camera {
  // A large map can already be smaller than the usual zoom floor when fitted.
  const k = Math.max(Math.min(cam.k, 0.075, fitScale), Math.min(3.5, cam.k * factor));
  return {
    x: to.x - (from.x - cam.x) * k / cam.k,
    y: to.y - (from.y - cam.y) * k / cam.k,
    k,
  };
}

function pinchGeometry(a: Point, b: Point, rect: DOMRect) {
  return {
    center: { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top },
    distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
  };
}

function mapPoint(e: Event, cam: Camera): Point {
  const rect = e.currentTarget.parentElement!.getBoundingClientRect();
  return { x: (e.clientX - rect.left - cam.x) / cam.k, y: (e.clientY - rect.top - cam.y) / cam.k };
}

export function useMapDrag(
  model: GraphModel, bundle: DatasetBundle, enabled: boolean,
  camera: { current: Camera }, fitScale: number, pan: (cam: Camera) => void,
  save: (bundle: DatasetBundle) => Promise<unknown>,
  onConvert: (conversion: DragConversion) => void,
  { selection, boxModel, onSelect, spaceHeld }: {
    selection: string[];
    /** The map as drawn, when a mouse drag from empty space may select items on it. */
    boxModel: GraphModel | null;
    onSelect: (ids: string[]) => void;
    spaceHeld: boolean;
  },
) {
  const drag = useRef<Gesture | null>(null);
  const touches = useRef(new Map<number, Point>());
  const pinch = useRef<ReturnType<typeof pinchGeometry> | null>(null);
  const [preview, show] = useState<Preview | null>(null);
  const [box, showBox] = useState<[Point, Point] | null>(null);

  function start(e: Event) {
    if (e.pointerType === "touch" && touches.current.size === 1 && drag.current) {
      const first = touches.current.get(drag.current.pointer)!;
      const second = { x: e.clientX, y: e.clientY };
      touches.current.set(e.pointerId, second);
      e.currentTarget.setPointerCapture(e.pointerId);
      pinch.current = pinchGeometry(first, second, e.currentTarget.parentElement!.getBoundingClientRect());
      // Cancel any node preview. Neither finger may commit a move after pinching.
      drag.current = { ...drag.current, id: undefined, cam: camera.current, moved: true };
      show(null);
      return;
    }
    if (e.button !== 0 || drag.current || !e.isPrimary) return;
    if (e.pointerType === "touch") touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const panning = spaceHeld;
    const node = panning ? null : (e.target as Element).closest("[data-concept],[data-cluster]");
    const id = enabled && node ? node.getAttribute("data-concept") ?? node.getAttribute("data-cluster") : null;
    // Grabbing something inside a selected group grabs that group, along with the rest of the selection.
    const grabbed = id ? selection.find(item => members(model, item).has(id)) : undefined;
    const ids = grabbed ? selection : id ? [id] : [];
    // Touch has no Space key, so one finger keeps panning.
    const boxing = !panning && !!boxModel && e.pointerType !== "touch" && e.target === e.currentTarget;
    drag.current = {
      // With Space held, even a press without movement must not count as a click.
      pointer: e.pointerId, start: { x: e.clientX, y: e.clientY }, cam: camera.current, moved: panning,
      corner: boxing ? mapPoint(e, camera.current) : undefined,
      id: grabbed ?? id ?? undefined,
      ids,
      moving: new Set(ids.flatMap(item => [...members(model, item)])),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function update(e: Event) {
    const d = drag.current;
    if (touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (d && pinch.current) {
        const [a, b] = touches.current.values();
        const next = pinchGeometry(a, b, e.currentTarget.parentElement!.getBoundingClientRect());
        pan(zoomAt(d.cam, next.distance / pinch.current.distance, pinch.current.center, next.center, fitScale));
        return;
      }
    }
    if (!d || d.pointer !== e.pointerId) return;
    const x = e.clientX - d.start.x, y = e.clientY - d.start.y;
    if (!d.moved && Math.hypot(x, y) <= 4) return;
    d.moved = true;
    if (d.corner) {
      showBox([d.corner, mapPoint(e, camera.current)]);
      return;
    }
    if (!d.id) {
      pan({ ...d.cam, x: d.cam.x + x, y: d.cam.y + y });
      return;
    }
    const cam = camera.current;
    const rawDelta = { x: x / cam.k, y: y / cam.k };
    const drop = e.shiftKey ? "" : dropTarget(model, d.moving, mapPoint(e, cam));
    // A selection can span groups. Unless the grabbed item changes group, each item stays in its own.
    const staying = d.ids.length > 1 && drop === parentOf(model, d.id) ? d.ids.length : 0;
    const target = staying ? "" : drop;
    const targetIsConcept = !!target && model.conceptById.has(target);
    const dissolving = staying ? [] : willDissolveGroups(model, d.ids, target);
    const { delta, guides } = e.altKey
      ? { delta: rawDelta, guides: [] }
      : snapGroupDrag(model, d.id, d.moving, drop, rawDelta, cam.k);
    const next = { delta, target, targetIsConcept, dissolving, staying, moving: d.moving, guides };
    show(next);
    return next;
  }

  function releasePinch(e: Event) {
    if (!touches.current.delete(e.pointerId) || !pinch.current) return false;
    pinch.current = null;
    const [[pointer, start]] = touches.current;
    drag.current = { pointer, start, cam: camera.current, ids: [], moving: new Set(), moved: true };
    return true;
  }

  function cancel(e: Event) {
    if (releasePinch(e)) return;
    if (drag.current?.pointer !== e.pointerId) return;
    drag.current = null;
    show(null);
    showBox(null);
  }

  function finish(e: Event) {
    if (releasePinch(e)) return false;
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return false;
    const result = update(e);
    drag.current = null;
    showBox(null);
    if (d.corner && d.moved && boxModel) onSelect(itemsInBox(boxModel, d.corner, mapPoint(e, camera.current)));
    if (result && d.id && enabled) {
      if (result.targetIsConcept || result.dissolving.length) {
        onConvert({
          grouped: result.targetIsConcept ? result.target : undefined,
          dissolved: result.dissolving,
        });
      }
      void save(moveEntity(bundle, model, d.ids, result.staying ? null : result.target, result.delta))
        .finally(() => show(null));
    } else show(null);
    return !d.moved;
  }

  function position(id: string, p: Point) {
    if (!preview?.moving.has(id)) return p;
    return { x: p.x + preview.delta.x, y: p.y + preview.delta.y };
  }

  return { start, update, cancel, finish, position, preview, box, drag };
}
