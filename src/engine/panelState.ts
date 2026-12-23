import type { ShortcutKeyEvent } from "./selection";

export const DETAILS_PANEL_STORAGE_KEY = "kg:details-panel-open";
export const DETAILS_PANEL_SHORTCUT_KEY = "]";

export type PanelStorage = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): PanelStorage | undefined {
  try {
    return typeof localStorage !== "undefined" ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function readDetailsPanelOpen(storage: PanelStorage | undefined = defaultStorage()): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(DETAILS_PANEL_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function writeDetailsPanelOpen(
  open: boolean,
  storage: PanelStorage | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(DETAILS_PANEL_STORAGE_KEY, String(open));
  } catch {
    // Storage may be unavailable.
  }
}

export type PanelToggleShortcutState = {
  isDragging: boolean;
  hasModal: boolean;
  isEditableTarget: boolean;
};

export function shouldToggleDetailsPanel(
  e: ShortcutKeyEvent,
  state: PanelToggleShortcutState,
): boolean {
  return (
    e.key === DETAILS_PANEL_SHORTCUT_KEY &&
    !e.repeat &&
    !e.defaultPrevented &&
    !e.isComposing &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    !state.isDragging &&
    !state.hasModal &&
    !state.isEditableTarget
  );
}
