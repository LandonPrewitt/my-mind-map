import type { ShortcutKeyEvent } from "./selection";

export type InlineTitleMode = "create" | "rename";
export type InlineTitleKeyAction = "commit" | "cancel" | null;

export type RenameShortcutState = {
  canRename: boolean;
  isDragging: boolean;
  hasModal: boolean;
  isEditableTarget: boolean;
};

/** Pick the next unused default node name ("New node", "New node 2", ...). */
export function nextDefaultNodeName(
  existingNames: Iterable<string>,
  base = "New node",
): string {
  const taken = new Set<string>();
  for (const name of existingNames) {
    taken.add(name.trim().toLowerCase());
  }
  let candidate = base;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) {
    candidate = `${base} ${n}`;
  }
  return candidate;
}

/** Resolve the final title when committing inline node naming or renaming. */
export function resolveNewNodeTitle(draft: string, fallback = "New node"): string {
  const trimmed = draft.trim();
  if (trimmed) return trimmed;
  return fallback.trim() || "New node";
}

/**
 * Resolve keyboard actions inside the inline node title input.
 * - Create mode: both Enter and Escape commit the typed text (or default name).
 * - Rename mode: Enter commits, Escape cancels and restores the previous title.
 */
export function inlineTitleKeyAction(
  e: Pick<ShortcutKeyEvent, "key" | "isComposing" | "defaultPrevented">,
  mode: InlineTitleMode = "create",
): InlineTitleKeyAction {
  if (e.defaultPrevented || e.isComposing) return null;
  if (e.key === "Enter") return "commit";
  if (e.key === "Escape") return mode === "rename" ? "cancel" : "commit";
  return null;
}

/** Keyboard shortcut ("F2") to start inline title renaming for the selected node. */
export function shouldTriggerInlineRename(
  e: ShortcutKeyEvent,
  state: RenameShortcutState,
): boolean {
  return (
    e.key === "F2" &&
    !e.repeat &&
    !e.defaultPrevented &&
    !e.isComposing &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    state.canRename &&
    !state.isDragging &&
    !state.hasModal &&
    !state.isEditableTarget
  );
}
