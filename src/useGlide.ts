import { useMemo, useState } from "react";
import type { GraphModel } from "./engine/graphModel";
import { blendModels, sizesDiffer } from "./engine/groupShape";
import { useTween } from "./useTween";

/**
 * Eases the drawn map from one arrangement to the next, group sizes and connections included.
 * Call `arm` with the current map just before saving a change; the next different map glides in
 * if a group changed size. Other changes keep the lighter slide that nodes already have.
 */
export function useGlide(model: GraphModel) {
  const [armed, arm] = useState<GraphModel | null>(null);
  const [run, start] = useState({ from: model, n: 0 });
  if (armed && armed !== model) {
    arm(null);
    if (sizesDiffer(armed, model)) start({ from: armed, n: run.n + 1 });
  }
  const t = Math.max(0, 1 - (run.n - useTween(run.n, 380)));
  const drawn = useMemo(() => blendModels(run.from, model, t), [run, model, t]);
  return { drawn, gliding: t < 1, arm };
}
