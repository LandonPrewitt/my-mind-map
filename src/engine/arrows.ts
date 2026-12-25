import { ArrowSchema, type Arrow, type DatasetBundle } from "../schema";
import { groupTree } from "./spatial";

export type ArrowStyle = Partial<Pick<Arrow, "direction" | "line" | "shape" | "color" | "thickness">>;

export function arrowsOf(bundle: DatasetBundle): Arrow[] {
  return bundle.arrows?.arrows ?? [];
}

/** Maps without arrows leave the list out, like maps made before arrows existed. */
export function withArrows(bundle: DatasetBundle, arrows: Arrow[]): DatasetBundle {
  if (arrows === bundle.arrows?.arrows || (!arrows.length && !bundle.arrows)) return bundle;
  const { arrows: _, ...rest } = bundle;
  return arrows.length ? { ...rest, arrows: { arrows } } : rest;
}

export function unusedArrowId(used: ReadonlySet<string>) {
  let n = used.size + 1;
  while (used.has(`arrow-${n}`)) n++;
  return `arrow-${n}`;
}

/** Draws an arrow, or finds the one that already goes from one to the other. */
export function connect(arrows: Arrow[], from: string, to: string): { arrows: Arrow[]; id: string } {
  if (from === to) return { arrows, id: "" };
  const existing = arrows.find((arrow) => arrow.from === from && arrow.to === to);
  if (existing) return { arrows, id: existing.id };
  const id = unusedArrowId(new Set(arrows.map((arrow) => arrow.id)));
  return { arrows: [...arrows, ArrowSchema.parse({ id, from, to })], id };
}

export function restyle(arrows: Arrow[], id: string, style: ArrowStyle): Arrow[] {
  return arrows.map((arrow) => arrow.id === id ? { ...arrow, ...style } : arrow);
}

/** Drops arrows that can't be drawn: a missing end, both ends the same, or a repeated id. */
export function usableArrows(bundle: DatasetBundle): Arrow[] {
  const arrows = arrowsOf(bundle);
  if (!arrows.length) return arrows;
  const nodes = new Set([...groupTree(bundle.subject.groups).keys(), ...bundle.concepts.concepts.map((c) => c.id)]);
  const seen = new Set<string>();
  const usable = arrows.filter(({ id, from, to }) => {
    if (seen.has(id) || from === to || !nodes.has(from) || !nodes.has(to)) return false;
    seen.add(id);
    return true;
  });
  return usable.length === arrows.length ? arrows : usable;
}

/** The same bundle when every arrow can be drawn. */
export function dropBrokenArrows(bundle: DatasetBundle): DatasetBundle {
  return withArrows(bundle, usableArrows(bundle));
}
