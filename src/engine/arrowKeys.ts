import type { ShortcutKeyEvent } from "./selection";

export type ShortcutState = { isDragging: boolean; hasModal: boolean; isEditableTarget: boolean };

export const ARROWS_SHORTCUT_KEY = "A";

const isFree = (e: ShortcutKeyEvent, state: ShortcutState) =>
  !e.repeat && !e.defaultPrevented && !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
  !state.isDragging && !state.hasModal && !state.isEditableTarget;

export function shouldToggleArrows(e: ShortcutKeyEvent, state: ShortcutState) {
  return e.key.toUpperCase() === ARROWS_SHORTCUT_KEY && isFree(e, state);
}

export function shouldRemoveArrow(e: ShortcutKeyEvent, state: ShortcutState) {
  return (e.key === "Backspace" || e.key === "Delete") && isFree(e, state);
}
