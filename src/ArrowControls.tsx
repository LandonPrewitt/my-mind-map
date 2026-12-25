import { motion } from "motion/react";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { arrowColorClass, arrowColors, DEFAULT_ARROW_COLOR, type ArrowSpot } from "./ArrowLayer";
import { ArrowBothWaysIcon } from "./components/icons/arrow-both-ways";
import { ArrowRightIcon } from "./components/icons/arrow-right";
import { LineIcon } from "./components/icons/line";
import { LineCurvedIcon } from "./components/icons/line-curved";
import { LineDottedIcon } from "./components/icons/line-dotted";
import { LineStraightIcon } from "./components/icons/line-straight";
import { TrashIcon } from "./components/icons/trash";
import { IconButton } from "./components/ui/IconButton";
import { Slider } from "./components/ui/Slider";
import { Tooltip } from "./components/ui/Tooltip";
import type { ArrowStyle } from "./engine/arrows";
import { shownThickness } from "./engine/arrowRoutes";
import { DEFAULT_PALETTE } from "./engine/groupColors";
import { cn } from "./lib/cn";
import { ARROW_THICKNESS, type Arrow, type Point } from "./schema";

type Camera = Point & { k: number };

const swatches = [undefined, ...DEFAULT_PALETTE.slice(0, 7)];
const swatchClass =
  "relative grid size-6 shrink-0 cursor-pointer place-items-center rounded-full transition hover:scale-112 " +
  "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const ring = "ring-2 ring-accent ring-offset-2 ring-offset-surface";
/** A color wheel, for choosing any color. */
const wheel = "conic-gradient(#fc91a5,#ffc26d,#b2dc77,#65eac1,#54c8ed,#91a6ff,#de9cff,#fc91a5)";
/** Typing in the color picker or dragging a slider changes the value many times, so wait before saving. */
const SETTLE_MS = 300;

/**
 * A small toolbar beside the selected arrow. It follows the arrow as the map or its nodes move.
 * While drawing it waits at the bottom instead, so it never covers the next node to draw from.
 */
export function ArrowControls({ arrow, angle, from, to, spot, camera, size, follow, docked, onChange, onRemove }: {
  arrow: Arrow;
  /** Which way "forward" goes on the map, in quarter turns clockwise from right. */
  angle: number;
  from: string;
  to: string;
  spot: RefObject<ArrowSpot>;
  camera: RefObject<Camera>;
  size: RefObject<{ w: number; h: number }>;
  /** Called by the camera on every frame. */
  follow: RefObject<(() => void) | null>;
  docked: boolean;
  onChange: (style: ArrowStyle, delay?: number) => void;
  onRemove: () => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const panel = holder.current, route = spot.current.route;
      if (!panel || !route) return;
      const { x, y, k } = camera.current, { w, h } = size.current;
      const { offsetWidth: width, offsetHeight: height } = panel;
      const middle = { x: x + route.middle.x * k, y: y + route.middle.y * k };
      const away = shownThickness(arrow.thickness, k) * k * 1.3 + 16;
      // Beside an upright arrow, above a level one, and on the other side when there is no room.
      let left = middle.x - width / 2, top = middle.y - away - height;
      if (Math.abs(route.start.y - route.end.y) > Math.abs(route.start.x - route.end.x)) {
        left = middle.x + away;
        top = middle.y - height / 2;
        if (left + width > w - 8) left = middle.x - away - width;
      } else if (top < 64) top = middle.y + away;
      if (docked) {
        left = (w - width) / 2;
        // On a narrow map, sit above the zoom buttons.
        top = h - height - (left < 170 ? 68 : 12);
      }
      // The map's own buttons sit along the top.
      left = Math.max(8, Math.min(w - width - 8, left));
      top = Math.max(60, Math.min(h - height - 8, top));
      panel.style.transform = `translate(${left}px, ${top}px)`;
    };
    place();
    const target = spot.current;
    target.place = place;
    follow.current = place;
    return () => {
      target.place = undefined;
      follow.current = null;
    };
  });

  const direction = (value: Arrow["direction"], label: string, icon: typeof LineIcon, turn: number) => (
    <IconButton
      icon={icon}
      label={label}
      variant="ghost"
      pressed={arrow.direction === value}
      style={{ "--turn": turn + "deg" } as React.CSSProperties}
      className="[&_svg]:rotate-(--turn) [&_svg]:transition-transform [&_svg]:duration-200"
      onClick={() => onChange({ direction: value })}
    />
  );
  const custom = !!arrow.color && !swatches.includes(arrow.color.toLowerCase());
  const line = angle % 180;
  const divider = <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-line" />;
  return (
    <div ref={holder} className="absolute top-0 left-0 z-10">
      <motion.div
        role="toolbar"
        aria-label="Arrow style"
        initial={{ opacity: 0, scale: 0.94, y: 4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.1 } }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="flex w-[336px] flex-col gap-2 rounded-card border border-line bg-surface p-2 shadow-popover"
      >
        <div className="flex items-center gap-0.5">
          {direction("forward", `Point to ${to}`, ArrowRightIcon, angle)}
          {direction("backward", `Point to ${from}`, ArrowRightIcon, angle + 180)}
          {direction("both", "Point both ways", ArrowBothWaysIcon, line)}
          {direction("none", "No arrowheads", LineIcon, line)}
          {divider}
          <IconButton icon={LineCurvedIcon} label="Curved line" variant="ghost" pressed={arrow.shape !== "straight"}
            onClick={() => onChange({ shape: undefined })} />
          <IconButton icon={LineStraightIcon} label="Straight line" variant="ghost" pressed={arrow.shape === "straight"}
            onClick={() => onChange({ shape: "straight" })} />
          {divider}
          <IconButton icon={LineDottedIcon} label="Dotted line" variant="ghost" pressed={arrow.line === "dotted"}
            onClick={() => onChange({ line: arrow.line === "dotted" ? "solid" : "dotted" })} />
          <IconButton icon={TrashIcon} label="Delete arrow" tooltip="Delete arrow (Backspace)" aria-keyshortcuts="Backspace Delete"
            variant="ghost" className="ml-auto enabled:hover:bg-danger-soft/10 enabled:hover:text-danger-soft" onClick={onRemove} />
        </div>
        <div className="flex items-center gap-2.5 px-1.5">
          <span aria-hidden="true" className="w-6 shrink-0 rounded-full bg-muted" style={{ height: Math.max(2, arrow.thickness * 0.6) }} />
          <Slider compact label="Thickness" value={arrow.thickness} min={ARROW_THICKNESS.min} max={ARROW_THICKNESS.max}
            valueText={String(arrow.thickness)} onChange={(thickness) => onChange({ thickness }, SETTLE_MS)} />
        </div>
        <div role="group" aria-label="Color" className="flex items-center justify-between px-1.5 pb-1">
          {swatches.map((color) => {
            const chosen = arrow.color?.toLowerCase() === color;
            const label = color ? `Color ${color}` : "Default color";
            return (
              <Tooltip key={label} content={label} describe={false}>
                <button type="button" aria-label={label} aria-pressed={chosen} onClick={() => onChange({ color })}
                  style={arrowColors(color)}
                  className={cn(swatchClass, arrowColorClass, "border border-line bg-current", chosen && ring)} />
              </Tooltip>
            );
          })}
          <Tooltip content="Any color" describe={false}>
            <label className={cn(swatchClass, custom && ring)} style={{ background: custom ? arrow.color : wheel }}>
              <input type="color" aria-label="Any color" className="srOnly" value={arrow.color ?? DEFAULT_ARROW_COLOR}
                onChange={(e) => onChange({ color: e.target.value }, SETTLE_MS)} />
            </label>
          </Tooltip>
        </div>
      </motion.div>
    </div>
  );
}
