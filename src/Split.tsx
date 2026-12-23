import { useEffect, useState, useRef, useLayoutEffect, type ReactNode } from "react";
import { Tooltip } from "./components/ui/Tooltip";
import { cn } from "./lib/cn";
const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
export default function Split({
  children,
  guide,
  left,
  leftOpen = false,
  rightOpen = true,
}: {
  children: [ReactNode, ReactNode];
  guide: boolean;
  left?: ReactNode;
  leftOpen?: boolean;
  rightOpen?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ stack: false, total: 1400 });
  const [ratios, setRatios] = useState<{ wide?: number; tall?: number }>({});
  const [dragging, setDragging] = useState(false);
  // Animate size changes only once the first layout has settled, so the map's first camera fit sees its final size.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(true), 600);
    return () => window.clearTimeout(t);
  }, []);
  const { stack, total } = dims;
  const hasLeft = Boolean(left);
  const leftWidth =
    hasLeft && leftOpen && !stack ? Math.round(clamp(total * 0.24, 300, 380)) : 0;
  const axis = stack ? "tall" : "wide",
    min = stack ? 195 : 275,
    max = stack
      ? total - 340
      : Math.max(min, Math.min(total * 0.6, total - leftWidth - 360));
  const normal = stack
    ? (guide ? 0.52 : 0.4) * total
    : guide
      ? clamp(total * 0.25, 370, 500)
      : clamp(total * 0.2, 320, 405);
  const extent = Math.round(
    clamp(
      ratios[axis] === undefined ? normal : ratios[axis]! * total,
      min,
      max,
    ),
  );
  const showPanel = stack ? rightOpen || (hasLeft && leftOpen) : rightOpen;
  const change = (n?: number) =>
    setRatios((old) => ({
      ...old,
      [axis]: n === undefined ? undefined : clamp(n, min, max) / total,
    }));
  useLayoutEffect(() => {
    const el = box.current!;
    function measure() {
      const stack = window.matchMedia("(width < 881px)").matches;
      setDims({ stack, total: stack ? el.clientHeight : el.clientWidth });
    }
    // Size the map before its first camera fit, including the stacked layout.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      // "graphbody" stays as a hook for graph.css rules that place the map and the panel.
      className={cn(
        "graphbody grid overflow-hidden rounded-card border border-line bg-surface shadow-raised",
        "min-[881px]:min-h-0 min-[881px]:flex-1 min-[881px]:grid-rows-[minmax(0,1fr)]",
        hasLeft
          ? "grid-cols-[var(--left)_minmax(0,1fr)_var(--divider)_var(--panel)]"
          : "grid-cols-[minmax(0,1fr)_var(--divider)_var(--panel)]",
        "max-[881px]:h-[max(600px,calc(100dvh-120px))] max-[881px]:grid-cols-[minmax(0,1fr)] max-[881px]:grid-rows-[var(--panel)_var(--divider)_minmax(0,1fr)]",
        // Glide to a new width when the guide opens or the size is reset; follow the pointer exactly while dragging.
        settled &&
          !dragging &&
          "transition-[grid-template-columns,grid-template-rows] duration-300 motion-reduce:transition-none",
        dragging && "select-none",
      )}
      ref={box}
      style={
        {
          "--panel": showPanel ? extent + "px" : "0px",
          "--panel-size": extent + "px",
          "--divider": showPanel ? "12px" : "0px",
          "--left": leftWidth + "px",
        } as React.CSSProperties
      }
    >
      {hasLeft && (
        <div
          aria-hidden={!leftOpen}
          inert={!leftOpen ? true : undefined}
          className={cn(
            "row-start-1 col-start-1 h-0 min-h-full min-w-0 overflow-hidden",
            stack && (leftOpen ? "z-20 h-auto min-h-0" : "hidden"),
          )}
        >
          {left}
        </div>
      )}
      {children[0]}
      <Tooltip content="Drag to resize · double-click to reset">
        <div
          role="separator"
          // "divider" stays as a hook for graph.css (it stops text selection in the panel mid-drag).
          className={cn(
            "divider group relative row-start-1 grid cursor-col-resize touch-none place-items-center bg-canvas select-none transition-opacity duration-200 motion-reduce:transition-none",
            hasLeft ? "col-start-3" : "col-start-2",
            "after:absolute after:inset-y-0 after:-inset-x-1 after:content-['']",
            "focus-visible:outline-none",
            "max-[881px]:row-start-2 max-[881px]:col-start-1 max-[881px]:cursor-row-resize max-[881px]:after:inset-x-0 max-[881px]:after:-inset-y-1.5",
            !showPanel && "pointer-events-none overflow-hidden opacity-0",
          )}
          aria-hidden={!showPanel || undefined}
          tabIndex={showPanel ? 0 : -1}
          aria-label="Resize details panel"
          aria-orientation={stack ? "horizontal" : "vertical"}
          aria-valuenow={extent}
          aria-valuemin={min}
          aria-valuemax={Math.round(max)}
          aria-valuetext={extent + " pixels"}
          onPointerDown={(e) => {
            if (e.button === 0) {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
            }
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const r = box.current!.getBoundingClientRect();
            change((stack ? e.clientY - r.top : r.right - e.clientX) - 7);
          }}
          onLostPointerCapture={() => setDragging(false)}
          onDoubleClick={() => change()}
          onKeyDown={(e) => {
            const delta = e.shiftKey ? 64 : 20;
            const key = e.key;
            if (key === "Home") change(min);
            else if (key === "End") change(max);
            else if (key === "Enter") change();
            else if (key === (stack ? "ArrowDown" : "ArrowLeft"))
              change(extent + delta);
            else if (key === (stack ? "ArrowUp" : "ArrowRight"))
              change(extent - delta);
            else return;
            e.preventDefault();
          }}
        >
          <i
            className={cn(
              "block h-[52px] w-1 rounded-[4px] bg-muted opacity-64 transition-all duration-300",
              "group-hover:h-[76px] group-hover:bg-accent group-hover:opacity-100",
              "group-focus-visible:h-[76px] group-focus-visible:bg-accent group-focus-visible:opacity-100",
              "group-active:bg-accent group-active:opacity-100",
              "max-[881px]:h-1 max-[881px]:w-[52px] max-[881px]:group-hover:h-1 max-[881px]:group-hover:w-[76px] max-[881px]:group-focus-visible:h-1 max-[881px]:group-focus-visible:w-[76px]",
              dragging && "bg-accent opacity-100",
            )}
          />
        </div>
      </Tooltip>
      <div
        aria-hidden={!rightOpen}
        inert={!rightOpen ? true : undefined}
        className={cn(
          "row-start-1 flex min-h-0 min-w-0 overflow-hidden transition-opacity duration-200 motion-reduce:transition-none",
          hasLeft ? "col-start-4" : "col-start-3",
          "max-[881px]:row-start-1 max-[881px]:col-start-1",
          !rightOpen && "opacity-0",
          stack && leftOpen && hasLeft && "hidden",
        )}
      >
        {children[1]}
      </div>
    </div>
  );
}
