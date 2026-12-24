/**
 * Tooltip: the app's replacement for the browser's `title=` tooltip.
 *
 * Shows after a short delay when the trigger is hovered with a mouse or reached with
 * the keyboard, hides on leave, blur, click or Escape. Once one tooltip has been
 * shown, moving to a neighbouring control shows its tooltip at once. Rendered in a
 * portal, kept on screen, and faded/scaled in and out.
 *
 * The child must be a single element that accepts a ref and pointer/focus handlers
 * (a DOM element or a component that forwards them). Disabled buttons do not
 * receive pointer events in every browser: wrap them in a <span> if their tooltip
 * must show.
 *
 * @example
 *   <Tooltip content="Rescan local mind maps">
 *     <button type="button" onClick={rescan}>…</button>
 *   </Tooltip>
 *
 *   // When the content repeats the accessible name, don't announce it twice:
 *   <Tooltip content="Close" describe={false}><button aria-label="Close">…</button></Tooltip>
 */
import { AnimatePresence, motion } from "motion/react";
import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";

import { cn } from "../../lib/cn";
import { mergeRefs, originFor, Portal, popIn, useAnchored, type Placement } from "./floating";

export interface TooltipProps {
  /** What the tooltip says. Nothing is rendered when empty. */
  content: ReactNode;
  /** The trigger: one element that accepts ref, pointer and focus props. */
  children: ReactElement;
  /** Preferred side; flips automatically when there is no room. Default "top". */
  side?: Placement;
  /** Hover delay in ms before the first tooltip shows. Default 450. */
  delay?: number;
  /** Turn the tooltip off without changing the tree. */
  disabled?: boolean;
  /**
   * Point the trigger's aria-describedby at the tooltip (default true). Set false
   * when the content repeats the trigger's accessible name, as IconButton does.
   */
  describe?: boolean;
  className?: string;
}

// When a tooltip closed moments ago, the next one opens without waiting.
let lastClosedAt = 0;
const WARM_WINDOW_MS = 500;

type TriggerProps = {
  ref?: Ref<HTMLElement>;
  onPointerEnter?: (e: PointerEvent<HTMLElement>) => void;
  onPointerLeave?: (e: PointerEvent<HTMLElement>) => void;
  onPointerDown?: (e: PointerEvent<HTMLElement>) => void;
  onFocus?: (e: FocusEvent<HTMLElement>) => void;
  onBlur?: (e: FocusEvent<HTMLElement>) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void;
  "aria-describedby"?: string;
};

export function Tooltip({
  content,
  children,
  side = "top",
  delay = 450,
  disabled = false,
  describe = true,
  className,
}: TooltipProps) {
  const id = useId();
  const [open, setOpenState] = useState(false);
  const openRef = useRef(false);
  const setOpen = useCallback((next: boolean) => {
    if (openRef.current && !next) lastClosedAt = Date.now();
    openRef.current = next;
    setOpenState(next);
  }, []);
  const timer = useRef<number | undefined>(undefined);
  const anchor = useRef<HTMLElement | null>(null);
  // Most tooltips are never opened, so only the ones that were pay for positioning.
  const used = useRef(false);
  used.current ||= open;

  const clear = () => window.clearTimeout(timer.current);
  const show = useCallback(
    (immediate = false) => {
      clear();
      if (immediate || Date.now() - lastClosedAt < WARM_WINDOW_MS) setOpen(true);
      else timer.current = window.setTimeout(() => setOpen(true), delay);
    },
    [delay, setOpen],
  );
  const hide = useCallback(() => {
    clear();
    setOpen(false);
  }, [setOpen]);

  useEffect(() => clear, []);
  const active = !disabled && content !== null && content !== undefined && content !== "" && content !== false;
  useEffect(() => {
    if (!active) hide();
  }, [active, hide]);

  const childRef = isValidElement<TriggerProps>(children) ? children.props.ref : undefined;
  const triggerRef = useMemo(() => mergeRefs(childRef, anchor), [childRef]);

  if (!isValidElement<TriggerProps>(children)) return children;
  const props = children.props;

  const trigger = cloneElement(children, {
    ref: triggerRef,
    onPointerEnter: (e) => {
      props.onPointerEnter?.(e);
      if (active && e.pointerType !== "touch") show();
    },
    onPointerLeave: (e) => {
      props.onPointerLeave?.(e);
      hide();
    },
    onPointerDown: (e) => {
      props.onPointerDown?.(e);
      hide();
    },
    onFocus: (e) => {
      props.onFocus?.(e);
      // Only keyboard focus: a mouse click also focuses, and we hide on press.
      if (active && e.currentTarget.matches(":focus-visible")) show(true);
    },
    onBlur: (e) => {
      props.onBlur?.(e);
      hide();
    },
    onKeyDown: (e) => {
      props.onKeyDown?.(e);
      if (e.key === "Escape" && open) hide();
    },
    "aria-describedby":
      describe && active && open
        ? [props["aria-describedby"], id].filter(Boolean).join(" ")
        : props["aria-describedby"],
  });

  return (
    <>
      {trigger}
      {used.current && (
        <Portal>
          <AnimatePresence>
            {active && open && (
              <TooltipPanel id={id} anchor={anchor.current} side={side} className={className}>
                {content}
              </TooltipPanel>
            )}
          </AnimatePresence>
        </Portal>
      )}
    </>
  );
}

function TooltipPanel({ id, anchor, side, className, children }: {
  id: string;
  anchor: HTMLElement | null;
  side: Placement;
  className?: string;
  children: ReactNode;
}) {
  const { refs, floatingStyles, placement } = useAnchored({ open: true, placement: side, offset: 6 });
  useLayoutEffect(() => refs.setReference(anchor), [refs, anchor]);
  return (
    <div ref={refs.setFloating} style={floatingStyles} className="pointer-events-none z-600">
      <motion.div
        id={id}
        role="tooltip"
        initial={popIn.initial}
        animate={popIn.animate}
        exit={popIn.exit}
        transition={popIn.transition}
        style={{ transformOrigin: originFor(placement) }}
        className={cn(
          "max-w-72 rounded-md bg-ink px-2 py-1 font-sans text-xs leading-snug font-medium text-canvas shadow-popover",
          className,
        )}
      >
        {children}
      </motion.div>
    </div>
  );
}
