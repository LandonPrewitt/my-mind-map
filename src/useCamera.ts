import { useLayoutEffect, useRef, useState } from "react";
import { OVERVIEW_ZOOM } from "./engine/labelFit";
import { createLiveZoom } from "./MapName";

type Camera = { x: number; y: number; k: number };
export const overscan = 96;
// Redrawing makes the browser measure every name again, so a gesture may stretch the drawn map this far first.
const maxStretch = 1.6;

/** How far past the edges nodes are drawn, so moving and zooming out reveal them without a redraw. */
export function drawnMargin({ w, h }: { w: number; h: number }) {
  return Math.max(overscan, Math.max(w, h) / 2);
}

export function cameraTransform({ x, y, k }: Camera) {
  return `translate(${x + overscan} ${y + overscan}) scale(${k})`;
}

/**
 * What the browser is told will change on the map's SVG. While "transform" is listed, it only
 * stretches the pictures it has already drawn. That is fast, but descriptions are drawn as separate
 * pictures and would stay blurry, so list it only while the map moves. "opacity" is always listed
 * to keep the SVG on its own layer, so starting to move doesn't draw the whole map again.
 */
export const layerHint = { resting: "opacity", moving: "opacity, transform" };

/** Moves the drawn map without redrawing it. */
export function stretchLayer(style: Pick<CSSStyleDeclaration, "transform" | "willChange">, transform: string) {
  style.willChange = layerHint.moving;
  style.transform = transform;
}

/** The map was just redrawn at its real size, so everything on it can be drawn sharp again. */
export function settleLayer(style: Pick<CSSStyleDeclaration, "transform" | "willChange">) {
  style.willChange = layerHint.resting;
  style.transform = "";
}

// Keep the SVG and grid under the pointer without reconciling the whole graph
// for each event. Refresh labels and visible nodes before reaching the margin.
export function useCamera() {
  const camRef = useRef<Camera>({ x: 0, y: 0, k: 1 });
  const layer = useRef<SVGSVGElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const tooltipPoint = useRef<{ x: number; y: number } | undefined>(undefined);
  /** Called on every camera frame, to keep something outside the SVG in place without a redraw. */
  const follow = useRef<(() => void) | null>(null);
  const percentage = useRef<HTMLSpanElement>(null);
  const rendered = useRef(camRef.current);
  const [liveZoom] = useState(createLiveZoom);
  const timer = useRef(0);
  const [, refresh] = useState(0);
  const cam = camRef.current;
  useLayoutEffect(() => {
    rendered.current = cam;
    if (layer.current) settleLayer(layer.current.style);
  });
  useLayoutEffect(() => () => clearTimeout(timer.current), []);

  function move(next: Camera | ((c: Camera) => Camera)) {
    clearTimeout(timer.current);
    camRef.current = typeof next === "function" ? next(camRef.current) : next;
    liveZoom.set(camRef.current.k);
    refresh(n => n + 1);
  }

  function track(next: Camera, { w, h }: { w: number; h: number }) {
    camRef.current = next;
    liveZoom.set(next.k);
    const base = rendered.current;
    const scale = next.k / base.k;
    if (layer.current) {
      const x = next.x - base.x * scale;
      const y = next.y - base.y * scale;
      stretchLayer(layer.current.style, `translate(${x}px, ${y}px) scale(${scale})`);
    }
    if (grid.current) {
      const gap = Math.max(13, next.k * 42);
      grid.current.style.backgroundSize = `${gap}px ${gap}px`;
      grid.current.style.backgroundPosition = `${next.x}px ${next.y}px`;
    }
    const point = tooltipPoint.current;
    if (tooltip.current && point) {
      tooltip.current.style.left = next.x + point.x * next.k + "px";
      tooltip.current.style.top = next.y + (point.y - 34) * next.k - 8 + "px";
    }
    follow.current?.();
    if (percentage.current) percentage.current.textContent = Math.round(next.k * 100) + "%";

    const ratio = 1 / scale;
    const dx = base.x - next.x * ratio;
    const dy = base.y - next.y * ratio;
    const margin = drawnMargin({ w, h });
    clearTimeout(timer.current);
    // Other names are shown from far away, so that switch needs a redraw too.
    const switches = (next.k < OVERVIEW_ZOOM) !== (base.k < OVERVIEW_ZOOM);
    if (switches || scale > maxStretch || ratio > maxStretch || dx < -margin || dy < -margin ||
        dx + w * ratio > w + margin || dy + h * ratio > h + margin) {
      move(next);
    } else {
      timer.current = window.setTimeout(() => move(camRef.current), 85);
    }
  }
  return { cam, camRef, layer, grid, tooltip, tooltipPoint, follow, percentage, liveZoom, move, track };
}
