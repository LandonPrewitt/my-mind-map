import type { NodeStyle } from "../schema/appearance";
import type { ShortcutKeyEvent } from "./selection";

export type ExpandShortcutState = {
  canExpand: boolean;
  isDragging: boolean;
  hasModal: boolean;
  isEditableTarget: boolean;
};

/** True when a node or group has a non-empty description that can be shown inline. */
export function hasInlineDescription(entity?: { definition?: string | null }): boolean {
  return Boolean(entity?.definition?.trim());
}

/** Toggle a node id in the ordered list of inline-expanded nodes (most recent last for top layering). */
export function toggleExpandedNode(expandedIds: readonly string[], id: string): string[] {
  if (!id) return [...expandedIds];
  const index = expandedIds.indexOf(id);
  if (index >= 0) {
    return [...expandedIds.slice(0, index), ...expandedIds.slice(index + 1)];
  }
  return [...expandedIds, id];
}

/** Move an already-expanded node id to the end of the list so it layers above sibling cards. */
export function promoteExpandedNode(expandedIds: readonly string[], id: string): string[] {
  const index = expandedIds.indexOf(id);
  if (index < 0 || index === expandedIds.length - 1) return [...expandedIds];
  return [...expandedIds.slice(0, index), ...expandedIds.slice(index + 1), id];
}

/** Whether a double-click inside an inline description card should enter in-place edit mode. */
export function canStartInlineEdit(state: {
  canEdit: boolean;
  isEditing: boolean;
  isLinkTarget: boolean;
}): boolean {
  return state.canEdit && !state.isEditing && !state.isLinkTarget;
}

/** Whether a key pressed while editing an inline description saves it: Escape or Ctrl/Cmd+Enter. */
export function shouldSaveInlineDescription(e: ShortcutKeyEvent): boolean {
  if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey) return false;
  const modified = Boolean(e.ctrlKey || e.metaKey);
  return (e.key === "Escape" && !modified) || (e.key === "Enter" && modified);
}

/** Drop ids that no longer exist or no longer have a description; preserve reference when unchanged. */
export function pruneExpandedNodes(
  expandedIds: readonly string[],
  entities: ReadonlyMap<string, { definition?: string | null }>,
): readonly string[] {
  let changed = false;
  const next: string[] = [];
  for (const id of expandedIds) {
    if (hasInlineDescription(entities.get(id))) {
      next.push(id);
    } else {
      changed = true;
    }
  }
  return changed ? next : expandedIds;
}

/** Keyboard shortcut ("E") to toggle inline description expansion for the selected node. */
export function shouldTriggerExpandDescription(
  e: ShortcutKeyEvent,
  state: ExpandShortcutState,
): boolean {
  return (
    e.key.toLowerCase() === "e" &&
    !e.repeat &&
    !e.defaultPrevented &&
    !e.isComposing &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    state.canExpand &&
    !state.isDragging &&
    !state.hasModal &&
    !state.isEditableTarget
  );
}

/**
 * Top-right button center strictly inside the 218×64 node face (centered at 0, 0),
 * tuned per shape so the circular button never protrudes outside the node border.
 */
export function expandButtonPosition(shape: NodeStyle["shape"]): { x: number; y: number } {
  switch (shape) {
    case "pill":
      return { x: 88, y: -15 };
    case "clipped":
      return { x: 92, y: -17 };
    case "rounded":
    case "square":
      return { x: 94, y: -18 };
  }
}
