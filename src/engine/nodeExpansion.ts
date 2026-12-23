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
 * Top-right badge center for the 218×64 node face (centered at 0, 0),
 * tuned per shape so it sits cleanly on the corner without colliding with tags or labels.
 */
export function expandButtonPosition(shape: NodeStyle["shape"]): { x: number; y: number } {
  switch (shape) {
    case "pill":
      return { x: 98, y: -24 };
    case "clipped":
      return { x: 101, y: -24 };
    case "rounded":
    case "square":
      return { x: 104, y: -28 };
  }
}
