/**
 * Shared plumbing for the floating primitives (Tooltip, Popover, Select, Combobox,
 * Dialog). Not a UI component itself; import it only from src/components/ui/.
 */
import {
  autoUpdate,
  flip,
  offset as offsetMiddleware,
  shift,
  size,
  useFloating,
  type Placement,
} from "@floating-ui/react-dom";
import type { Transition } from "motion/react";
import { useEffect, useRef, type ReactNode, type Ref, type RefCallback } from "react";
import { createPortal } from "react-dom";

export type { Placement };

/** Renders children into document.body so popups escape clipping and stacking. */
export function Portal({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

/** Combine several refs (callback or object) into one callback ref. */
export function mergeRefs<T>(...refs: Array<Ref<T> | undefined>): RefCallback<T> {
  return (value) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(value);
      else if (ref) (ref as { current: T | null }).current = value;
    }
  };
}

export interface AnchoredOptions {
  open: boolean;
  placement?: Placement;
  /** Gap between anchor and panel in px. */
  offset?: number;
  /** Make the panel at least as wide as the anchor (dropdowns). */
  matchWidth?: boolean;
  /** Cap the panel height to the space left on screen (dropdowns). */
  fitHeight?: boolean;
  /** Follow an anchor that moves without scrolling, such as one on the map. */
  follow?: boolean;
}

/**
 * Positions a floating panel next to an anchor and keeps it on screen: flips to
 * the other side when there is no room and slides along the edge with 8px of
 * padding. Pass `refs.setReference` to the anchor and `refs.setFloating` plus
 * `floatingStyles` to the panel.
 */
export function useAnchored({
  open,
  placement = "bottom-start",
  offset = 6,
  matchWidth = false,
  fitHeight = false,
  follow = false,
}: AnchoredOptions) {
  return useFloating({
    open,
    placement,
    strategy: "fixed",
    whileElementsMounted: (anchor, panel, update) => autoUpdate(anchor, panel, update, { animationFrame: follow }),
    middleware: [
      offsetMiddleware(offset),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply({ rects, availableHeight, elements }) {
          if (matchWidth) elements.floating.style.minWidth = `${rects.reference.width}px`;
          if (fitHeight) elements.floating.style.maxHeight = `${Math.max(120, Math.min(availableHeight, 360))}px`;
        },
      }),
    ],
  });
}

/** CSS transform-origin pointing back at the anchor, so panels grow out of it. */
export function originFor(placement: Placement): string {
  const [side, align] = placement.split("-") as [string, string | undefined];
  const cross = align === "start" ? "left" : align === "end" ? "right" : "center";
  const crossY = align === "start" ? "top" : align === "end" ? "bottom" : "center";
  switch (side) {
    case "top":
      return `${cross} bottom`;
    case "bottom":
      return `${cross} top`;
    case "left":
      return `right ${crossY}`;
    default:
      return `left ${crossY}`;
  }
}

/** Shared motion settings so every popup moves the same way. */
export const popIn = {
  initial: { opacity: 0, scale: 0.96 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.96 },
  transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } satisfies Transition,
};

/** Calls `onOutside` for pointer presses outside every given element. */
export function useOutsidePress(
  active: boolean,
  elements: Array<() => Element | null | undefined>,
  onOutside: (event: PointerEvent) => void,
) {
  const latest = useRef({ elements, onOutside });
  latest.current = { elements, onOutside };
  useEffect(() => {
    if (!active) return;
    const handle = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const inside = latest.current.elements.some((get) => get()?.contains(target));
      if (!inside) latest.current.onOutside(event);
    };
    document.addEventListener("pointerdown", handle, true);
    return () => document.removeEventListener("pointerdown", handle, true);
  }, [active]);
}

/** Text used for type-ahead and filtering: the explicit textValue or a string label. */
export function textOf(option: { label: ReactNode; textValue?: string; value: string }): string {
  if (option.textValue !== undefined) return option.textValue;
  if (typeof option.label === "string" || typeof option.label === "number") return String(option.label);
  return option.value;
}
