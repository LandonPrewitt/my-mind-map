import { useRef, useState, type PointerEvent } from "react";
import type { DatasetBundle, Point } from "./schema";
import type { GraphModel } from "./engine/graphModel";
import { dropTarget, members, moveEntity, willDissolveGroup } from "./engine/spatial";
import { snapGroupDrag, type AlignmentGuide } from "./engine/snap";

type Camera = Point & { k: number };
type Gesture = {
  pointer: number;
  start: Point;
  cam: Camera;
  moved: boolean;
  id?: string;
  moving: Set<string>;
};
export type DragConversion = { grouped?: string; dissolved?: string };
type Preview = {
  moving: Set<string>;
  delta: Point;
  target: string;
  targetIsConcept: boolean;
  dissolving: string;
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

export function useMapDrag(
  model: GraphModel, bundle: DatasetBundle, enabled: boolean,
  camera: { current: Camera }, fitScale: number, pan: (cam: Camera) => void,
  save: (bundle: DatasetBundle) => Promise<unknown>,
  onConvert?: (conversion: DragConversion) => void,
) {
  const drag = useRef<Gesture | null>(null);
  const touches = useRef(new Map<number, Point>());
  const pinch = useRef<ReturnType<typeof pinchGeometry> | null>(null);
  const [preview, show] = useState<Preview | null>(null);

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
    const node = (e.target as Element).closest("[data-concept],[data-cluster]");
    const id = enabled && node ? node.getAttribute("data-concept") ?? node.getAttribute("data-cluster") : null;
    drag.current = {
      pointer: e.pointerId, start: { x: e.clientX, y: e.clientY }, cam: camera.current, moved: false,
      id: id ?? undefined, moving: id ? members(model, id) : new Set(),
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
    if (!d.id) {
      pan({ ...d.cam, x: d.cam.x + x, y: d.cam.y + y });
      return;
    }
    const cam = camera.current;
    const rect = e.currentTarget.parentElement!.getBoundingClientRect();
    const pointer = {
      x: (e.clientX - rect.left - cam.x) / cam.k,
      y: (e.clientY - rect.top - cam.y) / cam.k,
    };
    const rawDelta = { x: x / cam.k, y: y / cam.k };
    const target = e.shiftKey ? "" : dropTarget(model, d.moving, pointer);
    const targetIsConcept = !!target && model.conceptById.has(target);
    const dissolving = willDissolveGroup(model, d.id, target);
    const { delta, guides } = e.altKey
      ? { delta: rawDelta, guides: [] }
      : snapGroupDrag(model, d.id, d.moving, target, rawDelta, cam.k);
    const next = { delta, target, targetIsConcept, dissolving, moving: d.moving, guides };
    show(next);
    return next;
  }

  function releasePinch(e: Event) {
    if (!touches.current.delete(e.pointerId) || !pinch.current) return false;
    pinch.current = null;
    const [[pointer, start]] = touches.current;
    drag.current = { pointer, start, cam: camera.current, moving: new Set(), moved: true };
    return true;
  }

  function cancel(e: Event) {
    if (releasePinch(e)) return;
    if (drag.current?.pointer !== e.pointerId) return;
    drag.current = null;
    show(null);
  }

  function finish(e: Event) {
    if (releasePinch(e)) return false;
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return false;
    const result = update(e);
    drag.current = null;
    if (result && d.id && enabled) {
      if (result.targetIsConcept || result.dissolving) {
        onConvert?.({
          grouped: result.targetIsConcept ? result.target : undefined,
          dissolved: result.dissolving || undefined,
        });
      }
      void save(moveEntity(bundle, model, d.id, result.target, result.delta))
        .finally(() => show(null));
    } else show(null);
    return !d.moved;
  }

  function position(id: string, p: Point) {
    if (!preview?.moving.has(id)) return p;
    return { x: p.x + preview.delta.x, y: p.y + preview.delta.y };
  }

  return { start, update, cancel, finish, position, preview, drag };
}
