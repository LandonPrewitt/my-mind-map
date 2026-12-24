import { memo, type CSSProperties } from "react";
import { lightEdge, luminance, mutedColor } from "./lib/color";
import { cn } from "./lib/cn";
import { fitLabel } from "./engine/labelFit";
import { MapName } from "./MapName";
import { measureText } from "./mapFonts";
import type { MapFontId, NodeStyle } from "./schema/appearance";

export function borderStroke(border: NodeStyle["border"], color: string, highlight?: string) {
  return {
    stroke: highlight ?? (border === "none" ? "transparent" : color),
    strokeDasharray: border === "dashed" ? "7 4" : undefined,
  };
}

export function contrast(color: string) {
  return luminance(color) > 0.179 ? "#000" : "#fff";
}

/** Values the light-edge and light-wash classes in index.css use in light mode only. */
export function lightModeStyle(vars: { edge?: string; width?: number; wash?: number }): CSSProperties {
  return {
    "--light-edge": vars.edge && lightEdge(vars.edge),
    "--light-edge-width": vars.width,
    "--light-wash": vars.wash,
  } as CSSProperties;
}

// Share tiles across all visible nodes, including during pan and zoom.
export const TextureDefs = memo(function TextureDefs({
  prefix,
}: {
  prefix: string;
}) {
  return (
    <defs>
      <linearGradient id={prefix + "fade"}>
        <stop stopColor="white" />
        <stop offset=".36" stopColor="white" stopOpacity=".08" />
        <stop offset=".64" stopColor="white" stopOpacity=".08" />
        <stop offset="1" stopColor="white" />
      </linearGradient>
      <mask id={prefix + "edges"} maskContentUnits="objectBoundingBox">
        <rect width="1" height="1" fill={`url(#${prefix}fade)`} />
      </mask>
      {["var(--ink)", "#fff", "#000"].map((color, i) => (
        <g key={i} color={color}>
          <pattern
            id={prefix + i + "dots"}
            patternUnits="userSpaceOnUse"
            width="8"
            height="8"
          >
            <circle cx="4" cy="4" r="1.3" fill="currentColor" />
          </pattern>
          <pattern
            id={prefix + i + "grid"}
            patternUnits="userSpaceOnUse"
            width="10"
            height="10"
          >
            <path
              d="M0 10V0H10"
              stroke="currentColor"
              strokeWidth="2"
              fill="none"
            />
          </pattern>
          <pattern
            id={prefix + i + "diagonal"}
            patternUnits="userSpaceOnUse"
            width="8"
            height="8"
          >
            <path d="M-1 9L9 -1" stroke="currentColor" />
          </pattern>
          <pattern
            id={prefix + i + "contours"}
            patternUnits="userSpaceOnUse"
            width="120"
            height="72"
          >
            {Array.from({ length: 16 }, (_, j) => (
              <path
                key={j}
                transform={`translate(0 ${j * 6 - 12})`}
                d="M0 0C24 0 23 -15 48 -8S86 15 104 5Q112 0 120 0"
                stroke="currentColor"
                fill="none"
              />
            ))}
          </pattern>
        </g>
      ))}
    </defs>
  );
});

export function MeaningIcon({ meaning }: Pick<FaceProps, "meaning">) {
  const thing = meaning === "thing";
  const label = thing ? "Thing" : "Concept";
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="-20 -20 40 40"
      className="inline-block size-[0.65em] align-[-0.02em]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinejoin="round"
    >
      <title>{label}</title>
      <SymbolMark icon={thing ? "cube" : "network"} />
    </svg>
  );
}

function SymbolMark({ icon }: Pick<NodeStyle, "icon">) {
  switch (icon) {
    case "none":
      return null;
    case "network":
      return (
        <>
          <path d="M-14 7L-2 -13L13 4L-14 7L4 14L13 4" />
          {[
            [-14, 7],
            [-2, -13],
            [13, 4],
            [4, 14],
          ].map(([cx, cy]) => (
            <circle
              key={cx}
              cx={cx}
              cy={cy}
              r="3"
              fill="currentColor"
              strokeWidth="1"
            />
          ))}
        </>
      );
    case "cube":
      return (
        <>
          <path
            d="M0 -17L15 -8V9L0 17L-15 9V-8Z"
            fill="currentColor"
            fillOpacity=".15"
          />
          <path d="M-15 -8L0 1L15 -8M0 1V17" />
        </>
      );
    case "ring":
      return <circle r="12" strokeWidth="5" />;
    case "square":
      return (
        <rect x="-11" y="-11" width="22" height="22" fill="currentColor" />
      );
  }
}

export function outline(
  width: number,
  height: number,
  radius: number,
  shape: NodeStyle["shape"],
) {
  const x = width / 2,
    y = height / 2;
  if (shape === "clipped") return `M-${x} -${y}H${x - 16}l16 16V${y}H-${x}Z`;
  const r = shape === "square" ? 0 : Math.min(radius, x, y);
  return `M${-x + r} -${y}H${x - r}q${r} 0 ${r} ${r}V${y - r}q0 ${r} -${r} ${r}H${-x + r}q-${r} 0 -${r} -${r}V${-y + r}q0 -${r} ${r} -${r}Z`;
}

export function labelSize(word: string, max: number, font: MapFontId) {
  return Math.min(max, 182 / (measureText(word, font) ?? 1));
}

type FaceProps = {
  style: NodeStyle;
  meaning: "concept" | "thing";
  inherited: string;
  prefix: string;
  name: string;
  /** The font of the surrounding SVG, used to fit the label to the node. */
  font: MapFontId;
  current?: boolean;
  highlighted?: boolean;
  unresolved?: boolean;
  hideLabel?: boolean;
  /** Fades the name out, for nodes seen from far away. */
  fadeLabel?: boolean;
  /** Less saturated, for nodes outside the selection. */
  muted?: boolean;
};

export function highlightNode(inFocusView: boolean, isNeighbor: boolean, isOnPath: boolean) {
  return isOnPath || (!inFocusView && isNeighbor);
}

// Shared opacity levels for dimmed map items unrelated to the active selection or filter.
export const dimmedOpacity = {
  node: 0.2,
  pathNode: 0.16,
  group: 0.42,
  edgeSameGroup: 0.14,
  edgeCrossGroup: 0.07,
} as const;

export function nodeOpacity({
  outside,
  pathMode,
  isOnPath,
  hasTag,
  questionHighlight,
  isQuestionNode,
  hasActive,
  current,
  isNeighbor,
}: {
  outside: boolean;
  pathMode: boolean;
  isOnPath: boolean;
  hasTag: boolean;
  questionHighlight: boolean;
  isQuestionNode: boolean;
  hasActive: boolean;
  current: boolean;
  isNeighbor: boolean;
}) {
  if (outside) return dimmedOpacity.node;
  if (pathMode) return isOnPath ? 1 : dimmedOpacity.pathNode;
  if (hasTag) return current || isNeighbor ? 1 : dimmedOpacity.node;
  if (questionHighlight) return isQuestionNode || current ? 1 : dimmedOpacity.node;
  return !hasActive || current || isNeighbor ? 1 : dimmedOpacity.node;
}

export function edgeOpacity({
  hidden = false,
  pathMode,
  tagOnly,
  lit,
  hasHighlight,
  sameGroup,
}: {
  hidden?: boolean;
  pathMode: boolean;
  tagOnly: boolean;
  lit: boolean;
  hasHighlight: boolean;
  sameGroup: boolean;
}) {
  if (hidden) return 0;
  if (pathMode) return lit ? 0.96 : 0.06;
  if (tagOnly) return 0.07;
  if (lit) return 0.9;
  if (hasHighlight) return sameGroup ? dimmedOpacity.edgeSameGroup : dimmedOpacity.edgeCrossGroup;
  return sameGroup ? 0.29 : 0.13;
}

export const NodeFace = memo(function NodeFace({
  style,
  meaning,
  inherited,
  prefix,
  name,
  font,
  current,
  highlighted,
  unresolved,
  hideLabel,
  fadeLabel = false,
  muted,
}: FaceProps) {
  const color = muted ? mutedColor(style.color ?? inherited) : style.color ?? inherited;
  const solid = current || style.fill === "solid";
  const ink = solid ? contrast(color) : "var(--ink)";
  const radius =
    style.shape === "pill" ? 32 : style.shape === "rounded" ? 15 : 0;
  const path = outline(218, 64, radius, style.shape);
  const strokeProps = borderStroke(
    unresolved && style.border !== "none" ? "dashed" : style.border,
    color,
    current || highlighted ? "var(--ink)" : undefined,
  );
  return (
    <>
      <path d={path} fill="var(--plane)" />
      <path
        d={path}
        fill={color}
        fillOpacity={solid ? 1 : style.fill === "wash" ? (unresolved ? 0.08 : 0.13) : 0}
        className={!solid && style.fill === "wash" ? "light-wash" : undefined}
        style={lightModeStyle({ wash: unresolved ? 0.28 : 0.42 })}
      />
      <Decoration
        {...{ style, meaning, prefix, ink }}
        path={path}
        x={-109}
        y={-32}
        width={218}
      />
      <path
        d={path}
        fill="none"
        {...strokeProps}
        // Selecting or highlighting recolors the outline but never thickens it.
        strokeWidth={1.6}
        style={lightModeStyle({ edge: color, width: 2.4 })}
        className={cn(
          strokeProps.stroke === color ? "light-edge" : "light-edge-width",
          "transition-[stroke-width,stroke] duration-[120ms] group-hover/node:stroke-ink group-focus-visible/node:stroke-ink",
          !current && !highlighted && "group-hover/node:[stroke-width:4px] group-focus-visible/node:[stroke-width:4px]",
        )}
      />
      {unresolved && (
        <circle
          cx={95}
          cy={-19}
          r={4.5}
          fill={solid ? ink : "var(--gold)"}
          fillOpacity={solid ? 0.8 : 0.95}
          pointerEvents="none"
        />
      )}
      {!hideLabel && (
        // Names grow to fill the node as it gets smaller on screen.
        <MapName
          name={name}
          font={font}
          place={(zoom) => ({ lines: fitLabel(name, font, zoom), weight: current ? 700 : zoom < 0.7 ? 650 : 550 })}
          dominantBaseline="central"
          fill={ink}
          hidden={fadeLabel}
          className={fadeLabel ? "pointer-events-none opacity-0 transition-opacity duration-150" : "transition-[opacity,font-weight] duration-150"}
        />
      )}
    </>
  );
});

export function Decoration({
  style,
  meaning,
  prefix,
  ink,
  path,
  x,
  y,
  width,
  groupRadius,
}: Pick<FaceProps, "style" | "meaning" | "prefix"> & {
  ink: string;
  path?: string;
  groupRadius?: number;
  x: number;
  y: number;
  width: number;
}) {
  const tile = ink === "#fff" ? 1 : ink === "#000" ? 2 : 0;
  const inset =
    groupRadius === undefined
      ? style.shape === "pill"
        ? 24
        : 15
      : Math.max(16, groupRadius * 0.75);
  return (
    <g pointerEvents="none" aria-hidden="true" color={ink}>
      {style.texture !== "none" && (
        <path
          d={
            path ??
            `M${x + inset} ${y + 5}h${width - inset * 2}v24h-${width - inset * 2}Z`
          }
          fill={`url(#${prefix}${tile}${style.texture})`}
          opacity=".25"
          mask={`url(#${prefix}edges)`}
        />
      )}
      {style.border === "double" &&
        (path ? (
          <path
            d={path}
            transform="scale(.96 .86)"
            fill="none"
            stroke="currentColor"
            opacity=".6"
          />
        ) : (
          <path
            d={outline(width - 10, -2 * y - 10, Math.max(0, (groupRadius ?? 17) - 5), style.shape)}
            fill="none"
            stroke="currentColor"
            opacity=".5"
          />
        ))}
      <g
        transform={`translate(${x + inset} ${y + (path ? 11 : 17)}) scale(.44)`}
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      >
        <SymbolMark icon={style.icon} />
      </g>
      {style.tag !== "none" && (
        <g
          transform={`translate(${x + width - inset - 26} ${y + (path ? 11 : 17)})`}
        >
          {style.tag === "tab" && (
            <rect
              x="-24"
              y="-7"
              width="48"
              height="14"
              rx="3"
              fill="currentColor"
              opacity=".16"
            />
          )}
          <text
            textAnchor="middle"
            y="3"
            fontSize="9"
            fontWeight="700"
            fill="currentColor"
          >
            {meaning.toUpperCase()}
          </text>
        </g>
      )}
    </g>
  );
}
