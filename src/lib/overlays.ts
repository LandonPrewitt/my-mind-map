const BLOCKING_OVERLAY_SELECTOR =
  '[aria-modal="true"], [role="dialog"], [role="alertdialog"], [role="listbox"], [role="combobox"][aria-expanded="true"]';

/** Whether something open on top, or the inline editor or tour the key was pressed in, handles Escape itself. */
export function hasBlockingOverlay(target: EventTarget | null): boolean {
  if (document.querySelector(BLOCKING_OVERLAY_SELECTOR)) return true;
  if (
    target instanceof Element &&
    target.closest('[data-inline-editing="true"], [aria-label="App tour"]')
  ) {
    return true;
  }
  return false;
}
