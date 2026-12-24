import { useCallback, useLayoutEffect, useRef } from "react";

/** A function that never changes identity but always runs the latest version, for memoized children. */
export function useStableCallback<A extends unknown[], R>(callback: (...args: A) => R) {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}
