import { memo, type CSSProperties, type SyntheticEvent } from "react";
import { motion } from "motion/react";
import { Markdown } from "./components/Markdown";
import { expandButtonPosition } from "./engine/nodeExpansion";
import { cn } from "./lib/cn";
import type { Point } from "./schema";
import type { NodeStyle } from "./schema/appearance";

const stopCanvasEvent = (e: SyntheticEvent) => {
  e.stopPropagation();
};

export const NodeExpandButton = memo(function NodeExpandButton({
  id,
  name,
  shape,
  expanded,
  tabIndex,
  onToggle,
  onHoverStart,
}: {
  id: string;
  name: string;
  shape: NodeStyle["shape"];
  expanded: boolean;
  tabIndex: number;
  onToggle: (id: string) => void;
  onHoverStart?: () => void;
}) {
  const pos = expandButtonPosition(shape);
  const label = expanded
    ? `Collapse description for ${name}`
    : `Expand description for ${name}`;

  return (
    <g
      role="button"
      tabIndex={tabIndex}
      aria-label={label}
      aria-expanded={expanded}
      data-expand-toggle={id}
      transform={`translate(${pos.x} ${pos.y})`}
      className={cn(
        "group/expand cursor-pointer outline-none transition-opacity duration-200 ease-fluid motion-reduce:transition-none",
        expanded
          ? "opacity-100"
          : "opacity-80 hover:opacity-100 focus-visible:opacity-100 group-hover/node:opacity-100 group-focus-visible/node:opacity-100",
      )}
      onPointerEnter={(e) => {
        e.stopPropagation();
        onHoverStart?.();
      }}
      onPointerDown={stopCanvasEvent}
      onMouseDown={stopCanvasEvent}
      onPointerUp={stopCanvasEvent}
      onDoubleClick={stopCanvasEvent}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(id);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onToggle(id);
        }
      }}
    >
      {/* Generous invisible hit area for effortless clicking at any zoom level */}
      <circle r={15} fill="transparent" />
      <circle
        r={10.5}
        className={cn(
          "transition-[fill,stroke,transform] duration-200 ease-fluid motion-reduce:transition-none",
          "group-hover/expand:scale-110 group-focus-visible/expand:scale-110",
          expanded
            ? "fill-accent stroke-accent"
            : "fill-surface stroke-line group-hover/expand:border-accent group-hover/expand:fill-accent group-hover/expand:stroke-accent group-focus-visible/expand:stroke-accent",
        )}
        strokeWidth={1.6}
      />
      <g
        style={{
          transform: expanded ? "rotate(45deg)" : "rotate(0deg)",
        }}
        className={cn(
          "transition-transform duration-200 ease-fluid motion-reduce:transition-none",
          expanded
            ? "stroke-on-accent"
            : "stroke-ink group-hover/expand:stroke-on-accent group-focus-visible/expand:stroke-accent",
        )}
        fill="none"
        strokeWidth={1.9}
        strokeLinecap="round"
      >
        <path d="M-4.2 0H4.2M0 -4.2V4.2" />
      </g>
    </g>
  );
});

export const InlineDescriptionCard = memo(function InlineDescriptionCard({
  id,
  name,
  definition,
  color,
  position,
  onHoverStart,
}: {
  id: string;
  name: string;
  definition: string;
  color: string;
  position: Point;
  onHoverStart?: () => void;
}) {
  return (
    <g style={{ transform: `translate(${position.x}px, ${position.y}px)` }}>
      <foreignObject
        x={-150}
        y={38}
        width={300}
        height={320}
        style={{ overflow: "visible", pointerEvents: "none" }}
      >
        <motion.div
          role="region"
          aria-label={`${name} description`}
          data-node-description={id}
          initial={{ opacity: 0, y: -6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.97, transition: { duration: 0.14 } }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          style={{ "--group-color": color, transformOrigin: "top center" } as CSSProperties}
          onPointerEnter={(e) => {
            e.stopPropagation();
            onHoverStart?.();
          }}
          onPointerDown={stopCanvasEvent}
          onMouseDown={stopCanvasEvent}
          onPointerUp={stopCanvasEvent}
          onDoubleClick={stopCanvasEvent}
          onClick={stopCanvasEvent}
          className={cn(
            "pointer-events-auto max-h-[260px] cursor-auto overflow-y-auto select-text",
            "rounded-card border border-line border-t-2 border-t-group bg-surface px-3.5 py-2.5",
            "font-sans text-[13px] leading-[1.55] text-ink shadow-popover",
          )}
        >
          <Markdown
            source={definition}
            className="space-y-2 text-[13px] leading-[1.55]"
          />
        </motion.div>
      </foreignObject>
    </g>
  );
});
