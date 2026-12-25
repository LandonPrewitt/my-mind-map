import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { DatasetBundle, Point } from "./schema";
import type { GraphModel } from "./engine/graphModel";
import { dropTarget, itemsInBox, members, moveEntity, parentOf, willDissolveGroups } from "./engine/spatial";
import { snapGroupDrag, type AlignmentGuide } from "./engine/snap";
import {
  keepArrangement, mixBox, resizeBoxes, resizeGroup, stretchBoxes, stretchedGroups, type BoxShape, type ResizeSide,
} from "./engine/groupShape";

/** How long to hold still on empty space, or inside a group, before a drag draws a selection box instead of moving something. */
export const HOLD_MS = 300;

/** How long boxes take to follow when Ctrl or Cmd is pressed or let go during a drag. */
const SWITCH_MS = 160;
/** Letting go of Ctrl or Cmd this shortly before the mouse button still counts as holding it. */
const RELEASE_GRACE_MS = 180;

type Camera = Point & { k: number };
/** What a drag needs to know about the pointer, kept so a key press alone can redraw it. */
type Pointer = Pick<PointerEvent<SVGSVGElement>, "clientX" | "clientY" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey" | "currentTarget">;
type Gesture = {
  pointer: number;
  start: Point;
  cam: Camera;
  moved: boolean;
  /** Runs until a press on empty space or inside a group has been held long enough to draw a selection box. */
  hold?: ReturnType<typeof setTimeout>;
  /** Where on the map the selection box starts, once the press has been held. */
  corner?: Point;
  /** What the selection box covers, once the press has been held. */
  covered?: string[];
  id?: string;
  /** Everything picked up with `id`: the whole selection, or just that item. */
  ids: string[];
  moving: Set<string>;
  /** The handle being dragged, when this resizes a group instead of moving it. */
  resize?: { id: string; side: ResizeSide };
  last?: Pointer;
  /** Whether the item is held inside its group, and when that last changed. */
  stretching?: boolean;
  switched: number;
  released: number;
  frame: number;
  timer?: ReturnType<typeof setTimeout>;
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
  /** The dragged items stay in their groups, which stretch around them. */
  stretching: boolean;
  /** The groups being stretched or resized. */
  reshaping: string[];
  /** Boxes that differ from the saved ones: those groups and every group around them. */
  boxes: Map<string, BoxShape>;
};
type Event = PointerEvent<SVGSVGElement>;
const unswitched = { switched: -Infinity, released: -Infinity, frame: 0 };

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

function mapPoint(e: Pointer, cam: Camera): Point {
  const rect = e.currentTarget.parentElement!.getBoundingClientRect();
  return { x: (e.clientX - rect.left - cam.x) / cam.k, y: (e.clientY - rect.top - cam.y) / cam.k };
}

export function useMapDrag(
  model: GraphModel, bundle: DatasetBundle, enabled: boolean,
  camera: { current: Camera }, fitScale: number, pan: (cam: Camera) => void,
  save: (bundle: DatasetBundle) => Promise<unknown>,
  onConvert: (conversion: DragConversion) => void,
  { selection, boxModel, onCover, onSelect, spaceHeld }: {
    selection: string[];
    /** The map as drawn, when a mouse drag from empty space or inside a group may select items on it. */
    boxModel: GraphModel | null;
    /** Called when the box starts, covering nothing, and then only when what it covers changes. */
    onCover: (ids: string[]) => void;
    onSelect: (ids: string[]) => void;
    spaceHeld: boolean;
  },
) {
  const drag = useRef<Gesture | null>(null);
  const touches = useRef(new Map<number, Point>());
  const pinch = useRef<ReturnType<typeof pinchGeometry> | null>(null);
  const [preview, show] = useState<Preview | null>(null);
  const [box, showBox] = useState<[Point, Point] | null>(null);

  function end(d: Gesture) {
    clearTimeout(d.hold);
    clearTimeout(d.timer);
    if (d.frame) cancelAnimationFrame(d.frame);
    drag.current = null;
    showBox(null);
  }

  function abandon(d: Gesture) {
    end(d);
    if (d.covered) onCover([]);
  }

  useEffect(() => {
    function stop(e: globalThis.Event) {
      const d = drag.current;
      if (!d?.hold && !d?.corner) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        // This press only cancels the box; it must not also close something else.
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      abandon(d);
    }
    window.addEventListener("blur", stop);
    window.addEventListener("keydown", stop, true);
    return () => {
      window.removeEventListener("blur", stop);
      window.removeEventListener("keydown", stop, true);
    };
  });
  useEffect(() => () => { if (drag.current) end(drag.current); }, []);

  // Pressing or letting go of Ctrl or Cmd takes effect without moving the mouse.
  useEffect(() => {
    function onModifier(e: KeyboardEvent) {
      const d = drag.current;
      if ((e.key !== "Control" && e.key !== "Meta") || !d?.last || !d.id || d.resize) return;
      const down = e.type === "keydown";
      d.last = { ...d.last, ctrlKey: down && e.key === "Control", metaKey: down && e.key === "Meta" };
      if (!down && d.stretching) d.released = performance.now();
      clearTimeout(d.timer);
      if (down) refresh();
      else d.timer = setTimeout(refresh, RELEASE_GRACE_MS + 1);
    }
    window.addEventListener("keydown", onModifier);
    window.addEventListener("keyup", onModifier);
    return () => {
      window.removeEventListener("keydown", onModifier);
      window.removeEventListener("keyup", onModifier);
    };
  });

  const latest = useRef(movePreview);
  latest.current = movePreview;
  function refresh() {
    const d = drag.current;
    if (d?.last && d.moved) latest.current(d, d.last);
  }

  function start(e: Event) {
    if (e.pointerType === "touch" && touches.current.size === 1 && drag.current) {
      const first = touches.current.get(drag.current.pointer)!;
      const second = { x: e.clientX, y: e.clientY };
      touches.current.set(e.pointerId, second);
      e.currentTarget.setPointerCapture(e.pointerId);
      pinch.current = pinchGeometry(first, second, e.currentTarget.parentElement!.getBoundingClientRect());
      // Cancel any node preview. Neither finger may commit a move after pinching.
      drag.current = { ...drag.current, id: undefined, resize: undefined, cam: camera.current, moved: true };
      show(null);
      return;
    }
    if (e.button !== 0 || drag.current || !e.isPrimary) return;
    if (e.pointerType === "touch") touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const panning = spaceHeld;
    const node = panning ? null : (e.target as Element).closest("[data-resize],[data-concept],[data-cluster]");
    const resized = enabled && node?.getAttribute("data-resize");
    const id = enabled && node ? node.getAttribute("data-concept") ?? node.getAttribute("data-cluster") : null;
    // Grabbing something inside a selected group grabs that group, along with the rest of the selection.
    const grabbed = id ? selection.find(item => members(model, item).has(id)) : undefined;
    const ids = grabbed ? selection : id ? [id] : [];
    // A group's title always drags the group, as do Shift, Alt, Ctrl and Cmd.
    const inGroup = !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && (e.target as Element).matches("[data-cluster]:not([data-entity-title])");
    // Touch has no Space key, so one finger keeps panning.
    const boxing = !panning && !!boxModel && e.pointerType !== "touch" && (e.target === e.currentTarget || inGroup);
    const d: Gesture = drag.current = {
      // With Space held, even a press without movement must not count as a click.
      pointer: e.pointerId, start: { x: e.clientX, y: e.clientY }, cam: camera.current, moved: panning,
      id: grabbed ?? id ?? undefined,
      ids,
      moving: new Set(ids.flatMap(item => [...members(model, item)])),
      ...(resized && { resize: { id: resized, side: node!.getAttribute("data-side") as ResizeSide } }),
      ...unswitched,
    };
    if (boxing) {
      const corner = mapPoint(e, camera.current);
      d.hold = setTimeout(() => {
        d.hold = undefined;
        d.corner = corner;
        d.covered = [];
        showBox([corner, corner]);
        onCover([]);
      }, HOLD_MS);
    }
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
    // Moving before the hold is over makes this a drag of the map or the group until release.
    clearTimeout(d.hold);
    d.hold = undefined;
    if (d.corner) {
      const point = mapPoint(e, camera.current);
      showBox([d.corner, point]);
      const covered = boxModel ? itemsInBox(boxModel, d.corner, point) : [];
      if (covered.join() !== d.covered?.join()) {
        d.covered = covered;
        onCover(covered);
      }
      return;
    }
    d.last = {
      clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, altKey: e.altKey,
      ctrlKey: e.ctrlKey, metaKey: e.metaKey, currentTarget: e.currentTarget,
    };
    if (!d.id && !d.resize) {
      pan({ ...d.cam, x: d.cam.x + x, y: d.cam.y + y });
      return;
    }
    return movePreview(d, d.last);
  }

  /** Shows where the drag would leave things. */
  function movePreview(d: Gesture, e: Pointer): Preview | undefined {
    const cam = camera.current;
    const rawDelta = { x: (e.clientX - d.start.x) / cam.k, y: (e.clientY - d.start.y) / cam.k };
    if (d.resize) {
      const { id, side } = d.resize;
      const next: Preview = {
        delta: rawDelta, target: "", targetIsConcept: false, dissolving: [], staying: 0, moving: d.moving, guides: [],
        stretching: false, reshaping: [id], boxes: resizeBoxes(model, id, side, rawDelta),
      };
      show(next);
      return next;
    }
    if (!d.id) return;

    const parents = stretchedGroups(model, d.ids);
    const now = performance.now();
    const stretching = parents.length > 0 &&
      (e.ctrlKey || e.metaKey || (!!d.stretching && now - d.released < RELEASE_GRACE_MS));
    if (stretching !== d.stretching) {
      if (d.stretching !== undefined) d.switched = now;
      d.stretching = stretching;
    }
    const drop = stretching ? parentOf(model, d.id) : e.shiftKey ? "" : dropTarget(model, d.moving, mapPoint(e, cam));
    // A selection can span groups. Unless the grabbed item changes group, each item stays in its own.
    const staying = d.ids.length > 1 && drop === parentOf(model, d.id) ? d.ids.length : 0;
    const target = staying || stretching ? "" : drop;
    const targetIsConcept = !!target && model.conceptById.has(target);
    const dissolving = staying || stretching ? [] : willDissolveGroups(model, d.ids, target);
    const { delta, guides } = e.altKey
      ? { delta: rawDelta, guides: [] }
      : snapGroupDrag(model, d.id, d.moving, drop, rawDelta, cam.k);
    // Pressing or letting go of the key partway eases the boxes instead of making them jump.
    const turned = Math.min(1, (now - d.switched) / SWITCH_MS);
    const share = stretching ? turned : 1 - turned;
    const boxes = share > 0 ? stretchBoxes(model, d.ids, d.moving, delta) : new Map<string, BoxShape>();
    if (share > 0 && share < 1) {
      for (const [id, box] of boxes) {
        const { center, halfW, halfH } = model.boundsById.get(id)!;
        boxes.set(id, mixBox({ center, width: halfW * 2, height: halfH * 2 }, box, share));
      }
    }
    if (turned < 1) {
      cancelAnimationFrame(d.frame);
      d.frame = requestAnimationFrame(refresh);
    }
    const next: Preview = {
      delta, target, targetIsConcept, dissolving, staying, moving: d.moving, guides,
      stretching, reshaping: stretching ? parents : [], boxes,
    };
    show(next);
    return next;
  }

  function releasePinch(e: Event) {
    if (!touches.current.delete(e.pointerId) || !pinch.current) return false;
    pinch.current = null;
    const [[pointer, start]] = touches.current;
    drag.current = { pointer, start, cam: camera.current, ids: [], moving: new Set(), moved: true, ...unswitched };
    return true;
  }

  function cancel(e: Event) {
    if (releasePinch(e)) return;
    if (drag.current?.pointer !== e.pointerId) return;
    abandon(drag.current);
    show(null);
  }

  function finish(e: Event) {
    if (releasePinch(e)) return false;
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return false;
    const result = update(e);
    end(d);
    if (d.covered && d.moved) onSelect(d.covered);
    if (result && d.resize && enabled) {
      void save(resizeGroup(bundle, model, d.resize.id, d.resize.side, result.delta)).finally(() => show(null));
    } else if (result?.stretching && enabled) {
      void save(keepArrangement(moveEntity(bundle, model, d.ids, null, result.delta), result.reshaping))
        .finally(() => show(null));
    } else if (result && d.id && enabled) {
      if (result.targetIsConcept || result.dissolving.length) {
        onConvert({
          grouped: result.targetIsConcept ? result.target : undefined,
          dissolved: result.dissolving,
        });
      }
      void save(moveEntity(bundle, model, d.ids, result.staying ? null : result.target, result.delta))
        .finally(() => show(null));
    } else show(null);
    return !d.moved && !d.resize;
  }

  function position(id: string, p: Point) {
    if (!preview?.moving.has(id)) return p;
    return { x: p.x + preview.delta.x, y: p.y + preview.delta.y };
  }

  /** A group's box as it is drawn right now. */
  function boxOf<T extends BoxShape & { id: string }>(saved: T): T {
    const reshaped = preview?.boxes.get(saved.id);
    return reshaped ? { ...saved, ...reshaped } : { ...saved, center: position(saved.id, saved.center) };
  }

  return { start, update, cancel, finish, position, boxOf, preview, box, drag };
}
