import { useCallback, useSyncExternalStore } from "react";

export const DEFINITION_FONT_SIZE_STORAGE_KEY = "kg:definition-font-size";
export const DEFINITION_FONT_SIZE_CSS_VAR = "--definition-font-size";
export const MIN_DEFINITION_FONT_SIZE = 11;
export const MAX_DEFINITION_FONT_SIZE = 18;
export const DEFAULT_DEFINITION_FONT_SIZE = 13;
export const DEFINITION_FONT_SIZE_STEP = 1;

export type FontSizeStorage = Pick<Storage, "getItem" | "setItem">;

export interface StyleTarget {
  style: {
    setProperty: (name: string, value: string) => void;
  };
}

function defaultStorage(): FontSizeStorage | undefined {
  try {
    return typeof localStorage !== "undefined" ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

function defaultRoot(): StyleTarget | null {
  return typeof document !== "undefined" ? document.documentElement : null;
}

export function clampDefinitionFontSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DEFINITION_FONT_SIZE;
  const snapped =
    MIN_DEFINITION_FONT_SIZE +
    Math.round((value - MIN_DEFINITION_FONT_SIZE) / DEFINITION_FONT_SIZE_STEP) *
      DEFINITION_FONT_SIZE_STEP;
  return Math.min(MAX_DEFINITION_FONT_SIZE, Math.max(MIN_DEFINITION_FONT_SIZE, snapped));
}

export function stepDefinitionFontSize(current: number, delta: number): number {
  const base = clampDefinitionFontSize(current);
  if (!Number.isFinite(delta) || delta === 0) return base;
  return clampDefinitionFontSize(base + delta * DEFINITION_FONT_SIZE_STEP);
}

export function readDefinitionFontSize(
  storage: FontSizeStorage | undefined = defaultStorage(),
): number {
  if (!storage) return DEFAULT_DEFINITION_FONT_SIZE;
  try {
    const raw = storage.getItem(DEFINITION_FONT_SIZE_STORAGE_KEY);
    if (raw === null || raw.trim() === "") return DEFAULT_DEFINITION_FONT_SIZE;
    return clampDefinitionFontSize(Number(raw));
  } catch {
    return DEFAULT_DEFINITION_FONT_SIZE;
  }
}

export function writeDefinitionFontSize(
  size: number,
  storage: FontSizeStorage | undefined = defaultStorage(),
): number {
  const clamped = clampDefinitionFontSize(size);
  if (storage) {
    try {
      storage.setItem(DEFINITION_FONT_SIZE_STORAGE_KEY, String(clamped));
    } catch {
      // Storage may be unavailable.
    }
  }
  return clamped;
}

export function applyDefinitionFontSize(
  size: number,
  root: StyleTarget | null = defaultRoot(),
): void {
  if (!root) return;
  root.style.setProperty(DEFINITION_FONT_SIZE_CSS_VAR, `${clampDefinitionFontSize(size)}px`);
}

let cachedFontSize: number | null = null;
let storageListenerBound = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function bindStorageListener(): void {
  if (storageListenerBound || typeof window === "undefined") return;
  storageListenerBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key !== DEFINITION_FONT_SIZE_STORAGE_KEY) return;
    const next = readDefinitionFontSize();
    if (next === cachedFontSize) return;
    cachedFontSize = next;
    applyDefinitionFontSize(next);
    notify();
  });
}

export function initDefinitionFontSize(): number {
  if (cachedFontSize === null) {
    cachedFontSize = readDefinitionFontSize();
  }
  applyDefinitionFontSize(cachedFontSize);
  bindStorageListener();
  return cachedFontSize;
}

export function getDefinitionFontSize(): number {
  if (cachedFontSize === null) {
    return initDefinitionFontSize();
  }
  return cachedFontSize;
}

export function setDefinitionFontSize(next: number): number {
  const clamped = writeDefinitionFontSize(next);
  const changed = cachedFontSize !== clamped;
  cachedFontSize = clamped;
  applyDefinitionFontSize(clamped);
  bindStorageListener();
  if (changed) notify();
  return clamped;
}

export function subscribeDefinitionFontSize(listener: () => void): () => void {
  initDefinitionFontSize();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDefinitionFontSize() {
  const fontSize = useSyncExternalStore(
    subscribeDefinitionFontSize,
    getDefinitionFontSize,
    () => DEFAULT_DEFINITION_FONT_SIZE,
  );

  const setFontSize = useCallback((next: number) => {
    setDefinitionFontSize(next);
  }, []);

  const increase = useCallback(() => {
    setDefinitionFontSize(stepDefinitionFontSize(getDefinitionFontSize(), 1));
  }, []);

  const decrease = useCallback(() => {
    setDefinitionFontSize(stepDefinitionFontSize(getDefinitionFontSize(), -1));
  }, []);

  const reset = useCallback(() => {
    setDefinitionFontSize(DEFAULT_DEFINITION_FONT_SIZE);
  }, []);

  return {
    fontSize,
    setFontSize,
    increase,
    decrease,
    reset,
    canDecrease: fontSize > MIN_DEFINITION_FONT_SIZE,
    canIncrease: fontSize < MAX_DEFINITION_FONT_SIZE,
    isDefault: fontSize === DEFAULT_DEFINITION_FONT_SIZE,
  };
}
