export type ShortcutKeyEvent = {
  key: string;
  repeat?: boolean;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
};

export type BackspaceDeleteState = {
  canDelete: boolean;
  isDragging: boolean;
  hasModal: boolean;
  isEditableTarget: boolean;
};

export function shouldTriggerBackspaceDelete(
  e: ShortcutKeyEvent,
  state: BackspaceDeleteState,
): boolean {
  return (
    e.key === "Backspace" &&
    !e.repeat &&
    !e.defaultPrevented &&
    !e.isComposing &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    state.canDelete &&
    !state.isDragging &&
    !state.hasModal &&
    !state.isEditableTarget
  );
}

export type ConfirmDialogFocus = "cancel" | "confirm" | null;
export type ConfirmDialogAction = "confirm" | "cancel" | "focus-cancel" | "focus-confirm";

export function confirmDialogKeyAction(
  e: ShortcutKeyEvent,
  confirmKeys?: readonly string[],
  focused: ConfirmDialogFocus = null,
): ConfirmDialogAction | null {
  if (e.defaultPrevented || e.isComposing || e.repeat) return null;
  if (e.key === "Escape") return "cancel";
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  if (
    e.key === "ArrowLeft" ||
    e.key === "ArrowRight" ||
    e.key === "ArrowUp" ||
    e.key === "ArrowDown"
  ) {
    if (focused === "cancel") return "focus-confirm";
    if (focused === "confirm") return "focus-cancel";
    return e.key === "ArrowLeft" || e.key === "ArrowUp" ? "focus-cancel" : "focus-confirm";
  }
  if (confirmKeys?.includes(e.key)) {
    return e.key === "Enter" && focused === "cancel" ? "cancel" : "confirm";
  }
  return null;
}

export type QuickDeleteState = {
  canDelete: boolean;
  isInlineTitleEditing: boolean;
};

export function quickDeleteTarget<T extends { id: string; name: string }>(
  selectedId: string,
  entityById: ReadonlyMap<string, T>,
  state: QuickDeleteState,
): T | null {
  if (!state.canDelete || state.isInlineTitleEditing || !selectedId) return null;
  return entityById.get(selectedId) ?? null;
}

export function selectedEntityId(chosen: string, tag: string, selectedGroupId: string): string {
  return tag ? selectedGroupId : chosen;
}

export type ClusterClickAction = "pick" | "filter";

export function clusterClickAction(pathMode: boolean, shiftKey: boolean): ClusterClickAction {
  return pathMode || shiftKey ? "pick" : "filter";
}

export function toggleConcept(first: string, second: string, id: string): [string, string] {
  if (id === first) return [second, ""];
  if (id === second) return [first, ""];
  if (!first) return [id, ""];
  return [first, second || id];
}

export function doubleClickTarget(
  first: string, current: string, count: number, eligible: boolean, mapMoved: boolean,
) {
  if (!eligible || count !== 2) return "";
  return mapMoved || first === current ? first : "";
}

export type DoubleClickAction = "rename" | "open";

/** Only the first click's hit counts: auto-focus can move the title away before the second. */
export function doubleClickAction(canRename: boolean, firstClickOnTitle: boolean): DoubleClickAction {
  return canRename && firstClickOnTitle ? "rename" : "open";
}

export function isUnconnectedPair(
  first: string,
  second: string,
  relationships: ReadonlyArray<{ from: string; to: string }>,
): boolean {
  if (!first || !second || first === second) return false;
  return !relationships.some(
    (e) => (e.from === first && e.to === second) || (e.from === second && e.to === first),
  );
}
