import type { ShortcutKeyEvent } from "./selection";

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

/** Resolve the final title when committing inline new-node naming. */
export function resolveNewNodeTitle(draft: string, fallback = "New node"): string {
  const trimmed = draft.trim();
  if (trimmed) return trimmed;
  return fallback.trim() || "New node";
}

/** Both Enter and Escape commit the inline title input on a newly created node. */
export function inlineTitleKeyAction(
  e: Pick<ShortcutKeyEvent, "key" | "isComposing" | "defaultPrevented">,
): "commit" | null {
  if (e.defaultPrevented || e.isComposing) return null;
  if (e.key === "Enter" || e.key === "Escape") return "commit";
  return null;
}
