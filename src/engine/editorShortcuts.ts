import type { ShortcutKeyEvent } from "./selection";

export type ExitEditModeEscapeState = {
  /** True when the edit form is inert/disabled (e.g. while saving or deleting). */
  disabled: boolean;
  /** True when a modal dialog, popover, listbox, expanded combobox, or inline editor is active. */
  hasBlockingOverlay: boolean;
};

/**
 * Whether an Escape keydown should exit side-panel edit mode (flushing any
 * pending auto-save). Works even when focus is inside an input, textarea, or
 * rich-text editor, while deferring to inner popovers/modals and IME composition.
 */
export function shouldExitEditModeOnEscape(
  e: ShortcutKeyEvent,
  state: ExitEditModeEscapeState,
): boolean {
  return (
    e.key === "Escape" &&
    !e.repeat &&
    !e.defaultPrevented &&
    !e.isComposing &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey &&
    !state.disabled &&
    !state.hasBlockingOverlay
  );
}
