import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import { cn } from "../../lib/cn";

const snap = (v: number, min: number, max: number, step: number) =>
  +Math.min(max, Math.max(min, min + Math.round((v - min) / step) * step)).toFixed(6);

/** A labelled custom slider: role="slider" with full keyboard and pointer support. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  valueText,
  compact = false,
  onChange,
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  valueText: string;
  /** Only the track, for toolbars. The label is still read out. */
  compact?: boolean;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const pct = ((value - min) / (max - min)) * 100;

  const fromPointer = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const next = snap(min + ((clientX - box.left) / box.width) * (max - min), min, max, step);
    if (next !== value) onChange(next);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const big = Math.max(step, snap((max - min) / 10, 0, max - min, step));
    const next: Record<string, number> = {
      ArrowRight: value + step,
      ArrowUp: value + step,
      ArrowLeft: value - step,
      ArrowDown: value - step,
      PageUp: value + big,
      PageDown: value - big,
      Home: min,
      End: max,
    };
    if (!(e.key in next)) return;
    e.preventDefault();
    const v = snap(next[e.key], min, max, step);
    if (v !== value) onChange(v);
  };

  return (
    <div className={compact ? "min-w-0 flex-1" : undefined}>
      <div className={compact ? "sr-only" : "flex items-center justify-between gap-4 font-semibold"}>
        <span id={id}>{label}</span>
        <span className="shrink-0 font-mono text-base text-accent tabular-nums">{valueText}</span>
      </div>
      <div
        ref={track}
        className={cn("group relative flex h-6 cursor-pointer touch-none items-center select-none", !compact && "mt-3")}
        onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
          // Stop the follow-up mousedown from moving focus away from the thumb.
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          fromPointer(e.clientX);
          e.currentTarget.querySelector<HTMLElement>("[role=slider]")?.focus({ preventScroll: true });
        }}
        onPointerMove={(e) => dragging && fromPointer(e.clientX)}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
      >
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
          <div
            className={cn(
              "h-full rounded-full bg-accent motion-reduce:transition-none",
              !dragging && "transition-[width] duration-200",
            )}
            style={{ width: pct + "%" }}
          />
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-labelledby={id}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={valueText}
          onKeyDown={onKeyDown}
          className={cn(
            "absolute top-1/2 size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface bg-accent shadow-raised",
            "transition-[left,scale,box-shadow] duration-200 group-hover:scale-115 motion-reduce:transition-none",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            dragging && "scale-125 transition-[scale,box-shadow]",
          )}
          style={{ left: pct + "%" }}
        />
      </div>
    </div>
  );
}
