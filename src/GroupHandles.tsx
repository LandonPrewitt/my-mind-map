import { useContext, useSyncExternalStore, type SyntheticEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MinimizeIcon } from "./components/icons/minimize";
import { IconButton } from "./components/ui/IconButton";
import type { BoxShape, ResizeSide } from "./engine/groupShape";
import { cn } from "./lib/cn";
import { LiveZoom } from "./MapName";

/** The zoom at this moment, so these stay the same size on screen without redrawing the map. */
function useLiveZoom() {
  const live = useContext(LiveZoom);
  const zoom = () => live.zoom;
  return useSyncExternalStore((changed) => live.listen(changed), zoom, zoom);
}

export const resizeCursors: Record<ResizeSide, string> = {
  n: "cursor-ns-resize", s: "cursor-ns-resize", e: "cursor-ew-resize", w: "cursor-ew-resize",
  nw: "cursor-nwse-resize", se: "cursor-nwse-resize", ne: "cursor-nesw-resize", sw: "cursor-nesw-resize",
};
const sides = ["n", "e", "s", "w"] as const;
const corners = ["nw", "ne", "sw", "se"] as const;
const grip = "transition-[fill] duration-150 ease-fluid group-hover/handle:fill-(--mint) motion-reduce:transition-none";

/** Edges and corners of the selected group that can be dragged to resize it. Sizes below are in screen pixels. */
export function GroupHandles({ id, box, radius, active, className }: {
  id: string;
  box: BoxShape;
  /** How rounded the box's corners are, so the corner handles sit on its outline. */
  radius: number;
  /** The handle being dragged, which stays filled while the pointer runs ahead of it. */
  active?: ResizeSide;
  className?: string;
}) {
  const px = 1 / useLiveZoom();
  const { center, width, height } = box;
  const right = width / 2, bottom = height / 2;
  // A box that is tiny on screen keeps one corner, so the rest can still be clicked and dragged.
  const tiny = Math.min(width, height) < 56 * px;
  const inset = Math.min(radius, right, bottom) * (1 - Math.SQRT1_2);
  const paint = (side: ResizeSide) =>
    ({ fill: active === side ? "var(--mint)" : "var(--plane)", stroke: "var(--mint)", strokeWidth: 1.5 * px });
  return (
    <g className={className} style={{ transform: `translate(${center.x}px, ${center.y}px)` }}>
      <g className="transition-opacity duration-150 ease-fluid starting:opacity-0">
        {sides.map((side) => {
          const upright = side === "e" || side === "w";
          const sign = side === "n" || side === "w" ? -1 : 1;
          const length = upright ? height : width;
          // The strip lies mostly outside the box, clear of the nodes along its edge.
          const thick = 11 * px, at = sign * ((upright ? right : bottom) + 2.5 * px);
          const long = 20 * px, thin = 5 * px, edge = sign * (upright ? right : bottom);
          return (
            <g key={side} data-resize={id} data-side={side} className={cn("group/handle", resizeCursors[side])}>
              <rect fill="transparent"
                x={upright ? at - thick / 2 : -length / 2} y={upright ? -length / 2 : at - thick / 2}
                width={upright ? thick : length} height={upright ? length : thick} />
              {length > 84 * px && <rect {...paint(side)} className={grip} rx={thin / 2}
                x={(upright ? edge : 0) - (upright ? thin : long) / 2} y={(upright ? 0 : edge) - (upright ? long : thin) / 2}
                width={upright ? thin : long} height={upright ? long : thin} />}
            </g>
          );
        })}
        {corners.map((side) => {
          if (tiny && side !== "se") return null;
          const x = (right - inset) * (side.includes("w") ? -1 : 1), y = (bottom - inset) * (side.includes("n") ? -1 : 1);
          return (
            <g key={side} data-resize={id} data-side={side} className={cn("group/handle", resizeCursors[side])}>
              <rect fill="transparent" x={x - 10 * px} y={y - 10 * px} width={20 * px} height={20 * px} />
              <rect {...paint(side)} className={grip} x={x - 4.5 * px} y={y - 4.5 * px} width={9 * px} height={9 * px} rx={2.5 * px} />
            </g>
          );
        })}
      </g>
    </g>
  );
}

const stop = (e: SyntheticEvent) => e.stopPropagation();

/** Sits just above the selected group's right corner while there is something to gather. */
export function CompactButton({ box, disabled, onCompact }: {
  /** Leave out to hide the button. */
  box?: BoxShape;
  disabled: boolean;
  onCompact: () => void;
}) {
  const px = 1 / useLiveZoom();
  return (
    <AnimatePresence>
      {box && (
        <motion.g
          key="compact"
          transform={`translate(${box.center.x + box.width / 2} ${box.center.y - box.height / 2}) scale(${px})`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onPointerDown={stop}
          onPointerUp={stop}
          onMouseDown={stop}
          onDoubleClick={stop}
        >
          <foreignObject x={-32} y={-42} width={32} height={32} className="overflow-visible">
            <IconButton icon={MinimizeIcon} label="Compact group" size="sm" className="shadow-raised"
              disabled={disabled} onClick={onCompact} />
          </foreignObject>
        </motion.g>
      )}
    </AnimatePresence>
  );
}
