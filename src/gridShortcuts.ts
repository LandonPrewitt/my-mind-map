import type { ShortcutKeyEvent } from "./engine/selection";
import { ARROWS_SHORTCUT_KEY } from "./engine/arrowKeys";
import { isMac } from "./lib/platform";

export type ShortcutScene = "keys-node" | "keys-save" | "keys-view" | "keys-edit" | "keys-mouse";

export interface GridShortcut {
  /** What to show on the key caps, in the order they are pressed. */
  keys: string[];
  does: string;
  /** Whether a key press counts as trying this shortcut. */
  matches: (e: ShortcutKeyEvent) => boolean;
}

const mod = isMac ? "⌘" : "Ctrl";

const plain = (key: string) => (e: ShortcutKeyEvent) =>
  e.key.toLowerCase() === key.toLowerCase() && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
const withMod = (key: string, shift = false) => (e: ShortcutKeyEvent) =>
  e.key.toLowerCase() === key.toLowerCase() && !!(e.ctrlKey || e.metaKey) && !e.altKey && !!e.shiftKey === shift;
const held = (key: string) => (e: ShortcutKeyEvent) => e.key === key;

/** The grid's keyboard shortcuts, grouped the way the app tour teaches them. */
export const gridShortcuts: Record<ShortcutScene, GridShortcut[]> = {
  "keys-node": [
    { keys: ["E"], does: "Open its description, or write one", matches: plain("e") },
    { keys: ["F2"], does: "Rename it", matches: plain("F2") },
    { keys: ["Backspace"], does: "Delete it (asks first)", matches: plain("Backspace") },
  ],
  "keys-save": [
    { keys: ["Enter"], does: "Save a name", matches: plain("Enter") },
    { keys: ["Esc"], does: "Save a description or side panel edit", matches: plain("Escape") },
    { keys: [mod, "Enter"], does: "Save a description", matches: withMod("Enter") },
  ],
  "keys-view": [
    { keys: ["/"], does: "Search the map", matches: e => e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey },
    { keys: ["]"], does: "Show or hide the side panel", matches: plain("]") },
    { keys: ["Tab"], does: "Step between nodes, then Enter to select", matches: plain("Tab") },
  ],
  "keys-edit": [
    { keys: [mod, "C"], does: "Copy a node or group", matches: withMod("c") },
    { keys: [mod, "V"], does: "Paste it", matches: withMod("v") },
    { keys: [mod, "Z"], does: "Undo a move", matches: withMod("z") },
    { keys: [mod, "Shift", "Z"], does: "Redo a move", matches: e => withMod("z", true)(e) || withMod("y")(e) },
    { keys: [ARROWS_SHORTCUT_KEY], does: "Draw arrows, or stop drawing", matches: plain(ARROWS_SHORTCUT_KEY) },
  ],
  "keys-mouse": [
    { keys: ["Space", "Drag"], does: "Move the map, even from a node", matches: held(" ") },
    { keys: ["Shift", "Click"], does: "Connect the selected node to another", matches: held("Shift") },
    { keys: ["Shift", "Drag"], does: "Move over a node without joining it", matches: held("Shift") },
    { keys: [isMac ? "⌥" : "Alt", "Drag"], does: "Move freely, without snapping", matches: held("Alt") },
    { keys: [mod, "Drag"], does: "Stretch the group a node or group is in", matches: held(isMac ? "Meta" : "Control") },
  ],
};

export function isShortcutScene(scene: string): scene is ShortcutScene {
  return scene in gridShortcuts;
}
