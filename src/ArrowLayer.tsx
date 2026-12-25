import { memo, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import { arrowShape, routeArrows, shownThickness, type ArrowBox, type ArrowRoute } from "./engine/arrowRoutes";
import { cn } from "./lib/cn";
import { lightEdge } from "./lib/color";
import { LiveZoom } from "./MapName";
import { ARROW_THICKNESS, type Arrow } from "./schema";
import type { createSketch } from "./useArrowTool";

export const DEFAULT_ARROW_COLOR = "#ffffff";
type Boxes = ReadonlyMap<string, ArrowBox>;

/** The arrow's color in both modes. Pale colors, white included, get a darker version in bright mode. */
export function arrowColors(color = DEFAULT_ARROW_COLOR) {
  return { "--arrow": color, "--arrow-light": lightEdge(color) } as CSSProperties;
}
export const arrowColorClass = "text-(--arrow-light) dark:text-(--arrow)";

/** Lets the open controls follow the middle of the selected arrow without redrawing the map. */
export type ArrowSpot = { route?: ArrowRoute; place?: () => void };

const GLIDE_MS = 220;
/** The browser's `ease-out` used by the map's nodes, so arrows and nodes travel together. */
function easeOut(x: number) {
  let low = 0, high = 1;
  for (let i = 0; i < 14; i++) {
    const s = (low + high) / 2;
    if (0.6 * (1 - s) * s * s + s * s * s < x) low = s;
    else high = s;
  }
  return 3 * (1 - low) * low * low + low * low * low;
}

const sameBox = (a: ArrowBox, b?: ArrowBox) =>
  !!b && a.center.x === b.center.x && a.center.y === b.center.y && a.halfW === b.halfW && a.halfH === b.halfH;

/** Where the boxes are this frame. Boxes that jump elsewhere glide there, as the nodes themselves do. */
function useGlidingBoxes(target: Boxes, instant: boolean): Boxes {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const state = useRef({ target, shown: target, from: null as Boxes | null, start: 0 });
  const s = state.current;
  if (s.target !== target) {
    const still = instant || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const moved = [...target].some(([id, box]) => s.shown.has(id) && !sameBox(box, s.shown.get(id)));
    s.from = moved && !still ? s.shown : null;
    s.start = performance.now();
    s.target = s.shown = target;
  }
  if (s.from) {
    const t = Math.min(1, (performance.now() - s.start) / GLIDE_MS);
    const share = easeOut(t);
    const mix = (a: number, b: number) => a + (b - a) * share;
    const { from } = s;
    s.shown = new Map([...target].map(([id, box]) => {
      const old = from.get(id);
      return [id, old ? {
        ...box,
        center: { x: mix(old.center.x, box.center.x), y: mix(old.center.y, box.center.y) },
        halfW: mix(old.halfW, box.halfW), halfH: mix(old.halfH, box.halfH),
      } : box];
    }));
    if (t >= 1) {
      s.from = null;
      s.shown = target;
    }
  }
  useEffect(() => {
    if (!s.from) return;
    const frame = requestAnimationFrame(redraw);
    return () => cancelAnimationFrame(frame);
  });
  return s.shown;
}

/** One arrow. It follows the zoom on its own, so it stays easy to see from far away. */
const ArrowPath = memo(function ArrowPath({ arrow, route, className }: {
  arrow: Pick<Arrow, "direction" | "line" | "thickness">;
  route: ArrowRoute;
  className?: string;
}) {
  const live = useContext(LiveZoom);
  const root = useRef<SVGGElement>(null);
  const attributes = (zoom: number) => {
    const { line, heads, width, soft, dots } = arrowShape(route, { ...arrow, thickness: shownThickness(arrow.thickness, zoom) });
    const dotting = dots
      ? { pathLength: dots, strokeDasharray: `0 ${((dots - 0.01) / dots).toFixed(4)}` }
      : { pathLength: undefined, strokeDasharray: undefined };
    return { line, heads, width, soft, dotting };
  };
  const { line, heads, width, soft, dotting } = attributes(live.zoom);

  useLayoutEffect(() => {
    let shown = shownThickness(1, live.zoom);
    return live.listen(() => {
      const next = shownThickness(1, live.zoom);
      if (next === shown || !root.current) return;
      shown = next;
      const { line, heads, width, soft, dotting } = attributes(live.zoom);
      for (const node of root.current.children) {
        const part = (node as SVGElement).dataset.part;
        if (part === "head") {
          node.setAttribute("d", heads);
          node.setAttribute("stroke-width", String(soft));
          continue;
        }
        node.setAttribute("d", line + (part === "line" ? "" : heads));
        node.setAttribute("stroke-width", String(width + (part === "line" ? 0 : part === "glow" ? GLOW : HIT)));
        if (part === "line" && dotting.pathLength) {
          node.setAttribute("pathLength", String(dotting.pathLength));
          node.setAttribute("stroke-dasharray", dotting.strokeDasharray);
        }
      }
    });
  });

  return (
    <g ref={root} fill="none" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path data-part="hit" d={line + heads} stroke="transparent" strokeWidth={width + HIT} />
      <path data-part="glow" d={line + heads} stroke="var(--mint)" strokeWidth={width + GLOW}
        className="pointer-events-none opacity-0 transition-opacity duration-150 group-hover/arrow:opacity-30 group-focus-visible/arrow:opacity-55 group-aria-pressed/arrow:opacity-55" />
      <path data-part="line" d={line} stroke="currentColor" strokeWidth={width} {...dotting} className="pointer-events-none" />
      <path data-part="head" d={heads} fill="currentColor" stroke="currentColor" strokeWidth={soft} className="pointer-events-none" />
    </g>
  );
});
const HIT = 22;
const GLOW = 11;

type LayerProps = {
  arrows: readonly Arrow[];
  boxes: Boxes;
  /** The boxes follow the pointer or another animation, so arrows must not lag behind. */
  instant: boolean;
  /** Arrows that touch none of these nodes are dimmed; null dims nothing. */
  lit: ReadonlySet<string> | null;
  selectedId: string;
  /** Called with an arrow picked by keyboard. Left out on maps that can't be changed. */
  onSelect?: (id: string) => void;
  nameOf: (id: string) => string;
  spot: RefObject<ArrowSpot>;
};

/** Every arrow on the map, drawn over the group boxes and under the nodes. */
export const ArrowLayer = memo(function ArrowLayer({ arrows, boxes, instant, lit, selectedId, onSelect, nameOf, spot }: LayerProps) {
  const shown = useGlidingBoxes(boxes, instant);
  const routes = useMemo(() => routeArrows(arrows, shown), [arrows, shown]);
  useLayoutEffect(() => {
    spot.current.route = routes.get(selectedId);
    spot.current.place?.();
  }, [routes, selectedId, spot]);

  return arrows.map((arrow) => {
    const route = routes.get(arrow.id);
    if (!route) return null;
    const selected = arrow.id === selectedId;
    const dimmed = lit && !selected && !lit.has(arrow.from) && !lit.has(arrow.to);
    const [from, to] = arrow.direction === "backward" ? [arrow.to, arrow.from] : [arrow.from, arrow.to];
    const join = arrow.direction === "both" ? "both ways between" : arrow.direction === "none" ? "line between" : "from";
    return (
      <g
        key={arrow.id}
        data-arrow={onSelect ? arrow.id : undefined}
        role={onSelect ? "button" : "img"}
        aria-label={`Arrow ${join} ${nameOf(from)} ${join === "from" ? "to" : "and"} ${nameOf(to)}`}
        aria-pressed={onSelect ? selected : undefined}
        tabIndex={onSelect ? 0 : undefined}
        onKeyDown={onSelect && ((e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          onSelect(arrow.id);
        })}
        style={arrowColors(arrow.color)}
        className={cn(
          "group/arrow outline-none transition-[opacity,color] duration-150 ease-fluid starting:opacity-0",
          arrowColorClass,
          onSelect ? "cursor-pointer" : "pointer-events-none",
          dimmed ? "opacity-30" : "opacity-100",
        )}
      >
        <ArrowPath arrow={arrow} route={route} />
      </g>
    );
  });
});

const SKETCH = { direction: "forward", line: "solid", thickness: ARROW_THICKNESS.default } as const;

/** The arrow being drawn, and an outline around the nodes it would connect. */
export function ArrowSketchLayer({ sketch, boundsOf, outlineOf }: {
  sketch: ReturnType<typeof createSketch>;
  boundsOf: (id: string) => ArrowBox | undefined;
  /** The outline of a node or group, a little larger than the shape itself. */
  outlineOf: (id: string) => string;
}) {
  const live = useContext(LiveZoom);
  const drawn = useSyncExternalStore(sketch.listen, sketch.get, sketch.get);
  if (!drawn) return null;
  const { from, to, point } = drawn;
  const a = boundsOf(from);
  const b = to ? boundsOf(to) : { center: point, halfW: 0, halfH: 0 };
  const route = a && b && routeArrows([{ id: "sketch", from: "a", to: "b", thickness: SKETCH.thickness }], new Map([["a", a], ["b", b]])).get("sketch");
  return (
    <g className="pointer-events-none" aria-hidden="true">
      {[from, to].map((id) => {
        const box = id && boundsOf(id);
        return box && (
          <path key={id} d={outlineOf(id)} transform={`translate(${box.center.x} ${box.center.y})`}
            fill="var(--mint)" fillOpacity={id === to && from ? 0.12 : 0} stroke="var(--mint)"
            strokeWidth={(id === to && from ? 4 : 2.5) / Math.min(1, live.zoom)}
            className="transition-opacity duration-150 starting:opacity-0" />
        );
      })}
      {route && (
        <g style={arrowColors()} className={arrowColorClass} opacity={to ? 1 : 0.75}>
          <ArrowPath arrow={SKETCH} route={route} />
        </g>
      )}
    </g>
  );
}
