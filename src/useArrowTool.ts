import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { useConfirm } from "./components/ui/ConfirmDialog";
import { connect, restyle, usableArrows, withArrows, type ArrowStyle } from "./engine/arrows";
import { shouldRemoveArrow, shouldToggleArrows, type ShortcutState } from "./engine/arrowKeys";
import { useStableCallback } from "./lib/useStableCallback";
import type { Arrow, DatasetBundle, Point } from "./schema";

/** The arrow being drawn. Before a drag starts, only `to` is set: the node under the pointer. */
export type ArrowSketch = { from: string; to: string; point: Point };

/** Holds the arrow being drawn, so that following the pointer doesn't redraw the whole map. */
export function createSketch() {
  let current: ArrowSketch | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next: ArrowSketch | null) {
      if (next === current) return;
      current = next;
      for (const listener of listeners) listener();
    },
    listen(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

type Event = PointerEvent<SVGSVGElement>;
const nodeAt = (element: Element | null) => {
  const node = element?.closest("[data-concept],[data-cluster]");
  return node?.getAttribute("data-concept") ?? node?.getAttribute("data-cluster") ?? "";
};

/** Drawing, selecting and changing arrows on the map. */
export function useArrowTool({ bundle, canEdit, busy, blocked, prepare, save, isDragging, shortcutState, toMap }: {
  bundle: DatasetBundle;
  canEdit: boolean;
  busy: boolean;
  /** Another tool or form is open, so arrows can only be looked at. */
  blocked: boolean;
  /** Closes whatever would be in the way, just before drawing starts. */
  prepare: () => void;
  save: (bundle: DatasetBundle) => Promise<{ ok: boolean }>;
  isDragging: () => boolean;
  shortcutState: (e: KeyboardEvent) => ShortcutState;
  toMap: (clientX: number, clientY: number) => Point;
}) {
  const confirm = useConfirm();
  const [active, setActive] = useState(false);
  const [picked, select] = useState("");
  const [sketch] = useState(createSketch);
  // Changes show at once. They are saved together after a short pause, once no other save is running.
  const [draft, setDraft] = useState<{ arrows: Arrow[]; at: number } | null>(null);
  const list = useMemo(() => usableArrows(draft ? withArrows(bundle, draft.arrows) : bundle), [bundle, draft]);
  const latest = useRef(list);
  latest.current = list;
  const drawing = useRef<{ pointer: number; from: string; start: Point; moved: boolean } | null>(null);

  const editable = canEdit && !blocked;
  const on = active && editable;
  const selected = editable ? list.find((arrow) => arrow.id === picked) : undefined;
  useEffect(() => {
    if (blocked) {
      setActive(false);
      select("");
    }
  }, [blocked]);

  function change(arrows: Arrow[], delay = 0) {
    if (arrows === latest.current) return;
    latest.current = arrows;
    setDraft({ arrows, at: Date.now() + delay });
  }

  const flush = useStableCallback(async (saving: NonNullable<typeof draft>) => {
    await save(withArrows(bundle, usableArrows(withArrows(bundle, saving.arrows))));
    // Keep anything changed in the meantime for the next save. A failed save goes back to the saved arrows.
    setDraft((current) => current === saving ? null : current);
  });
  useEffect(() => {
    if (!draft || busy) return;
    let timer = 0;
    const attempt = () => {
      // Saving during a drag would stop it from being saved itself.
      if (isDragging()) timer = window.setTimeout(attempt, 100);
      else void flush(draft);
    };
    timer = window.setTimeout(attempt, Math.max(0, draft.at - Date.now()));
    return () => clearTimeout(timer);
  }, [draft, busy]);
  // Leaving the map during the pause must not lose the change.
  const unsaved = useRef(draft);
  unsaved.current = draft;
  useEffect(() => () => { if (unsaved.current) void flush(unsaved.current); }, []);

  function stopDrawing() {
    drawing.current = null;
    sketch.set(null);
  }
  useEffect(() => { if (!on) stopDrawing(); }, [on]);

  function toggle() {
    if (!on) prepare();
    setActive(!on);
  }

  const remove = useStableCallback(async () => {
    if (!selected) return;
    const { id } = selected;
    const ok = await confirm({
      title: "Delete this arrow?",
      confirmLabel: "Delete",
      danger: true,
      compact: true,
      confirmKeys: ["Backspace", "Delete", "Enter"],
    });
    if (!ok) return;
    select("");
    change(latest.current.filter((arrow) => arrow.id !== id));
  });

  const changeSelected = useStableCallback((style: ArrowStyle, delay?: number) => {
    if (selected) change(restyle(latest.current, selected.id, style), delay);
  });

  const onKey = useStableCallback((e: KeyboardEvent) => {
    // Keys pressed inside the tour are only practice.
    if (e.target instanceof Element && e.target.closest('[aria-label="App tour"]')) return;
    const state = shortcutState(e);
    if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && !state.isDragging && !state.hasModal && !state.isEditableTarget) {
      if (drawing.current) stopDrawing();
      else if (selected) select("");
      else if (on) setActive(false);
      else return;
      e.preventDefault();
    } else if (canEdit && shouldToggleArrows(e, { ...state, isDragging: state.isDragging || !!drawing.current })) {
      e.preventDefault();
      toggle();
    } else if (selected && shouldRemoveArrow(e, state)) {
      e.preventDefault();
      void remove();
    }
  });
  useEffect(() => {
    const cancel = () => drawing.current && stopDrawing();
    // Before the map's own shortcuts, so Escape closes one thing at a time.
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", cancel);
    };
  }, []);

  /** Starts an arrow when the press lands on a node or group; otherwise the map handles it. */
  function start(e: Event) {
    if (!on || drawing.current || e.button !== 0 || !e.isPrimary) return false;
    const from = nodeAt(e.target as Element);
    if (!from) return false;
    drawing.current = { pointer: e.pointerId, from, start: { x: e.clientX, y: e.clientY }, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    select("");
    return true;
  }

  function move(e: Event) {
    const d = drawing.current;
    if (!d) {
      if (!on || e.pointerType === "touch") return false;
      const to = isDragging() ? "" : nodeAt(e.target as Element);
      if (to !== (sketch.get()?.to ?? "")) sketch.set(to ? { from: "", to, point: { x: 0, y: 0 } } : null);
      return false;
    }
    if (d.pointer !== e.pointerId) return true;
    if (!d.moved && Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) <= 4) return true;
    d.moved = true;
    const to = nodeAt(document.elementFromPoint(e.clientX, e.clientY));
    sketch.set({ from: d.from, to: to === d.from ? "" : to, point: toMap(e.clientX, e.clientY) });
    return true;
  }

  function finish(e: Event) {
    const d = drawing.current;
    if (!d || d.pointer !== e.pointerId) return !!d;
    move(e);
    const to = d.moved ? sketch.get()?.to : "";
    stopDrawing();
    if (to) {
      const next = connect(latest.current, d.from, to);
      change(next.arrows);
      select(next.id);
    }
    return true;
  }

  function cancel(e: Event) {
    if (drawing.current?.pointer === e.pointerId) stopDrawing();
  }

  return {
    list, on, selected, sketch, editable, toggle, select, remove,
    change: changeSelected, isDrawing: () => !!drawing.current, start, move, finish, cancel,
    leave: () => { if (!drawing.current) sketch.set(null); },
  };
}
