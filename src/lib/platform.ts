/** True on Apple devices, where shortcuts use ⌘ and ⌥ instead of Ctrl and Alt. */
export const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
