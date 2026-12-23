import type { DatasetBundle, Group } from "../schema";

export const DEFAULT_PALETTE = [
  "#54c8ed",
  "#de9cff",
  "#ffc26d",
  "#91a6ff",
  "#65eac1",
  "#fc91a5",
  "#b2dc77",
  "#f59e77",
  "#7cd4fd",
  "#f4a261",
];

/** Colors closer than this (straight-line RGB distance) look the same on the map. */
const LOOKALIKE_DISTANCE = 47;

function distance(a: string, b: string): number {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return Math.hypot(...[0, 1, 2].map(i => channel(a, i) - channel(b, i)));
}

function hslToHex(h: number, s: number, l: number): string {
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Pick a color no group uses yet: a palette color if one still stands out, else the most different hue. */
export function pickUnusedColor(used: Iterable<string>): string {
  const taken = [...used];
  const nearest = (color: string) => Math.min(...taken.map(t => distance(color, t)));
  const fromPalette = DEFAULT_PALETTE.find(color => nearest(color) >= LOOKALIKE_DISTANCE);
  if (fromPalette) return fromPalette;

  const hues = Math.max(36, taken.length + 1);
  let best = "";
  let bestDistance = -1;
  for (let i = 0; i < hues; i++) {
    for (const [s, l] of [[0.85, 0.72], [0.55, 0.58]]) {
      const color = hslToHex((i * 360) / hues, s, l);
      const d = nearest(color);
      if (d > bestDistance) [best, bestDistance] = [color, d];
    }
  }
  return best;
}

/**
 * One unique color per top-level group (subgroups share their top-level group's color).
 * The first group holding a saved color keeps it; missing and repeated colors are replaced.
 */
export function uniqueGroupColors(groups: readonly Group[]): Map<string, string> {
  const colors = new Map<string, string>();
  const used = new Set<string>();
  for (const { id, color } of groups) {
    if (!color || used.has(color.toLowerCase())) continue;
    colors.set(id, color);
    used.add(color.toLowerCase());
  }
  for (const { id } of groups) {
    if (colors.has(id)) continue;
    const color = pickUnusedColor(used);
    colors.set(id, color);
    used.add(color);
  }
  return colors;
}

/** Write unique colors into the map so they stay put; returns the same bundle when nothing changes. */
export function withUniqueGroupColors(bundle: DatasetBundle): DatasetBundle {
  const colors = uniqueGroupColors(bundle.subject.groups);
  if (bundle.subject.groups.every(g => g.color === colors.get(g.id))) return bundle;
  const groups = bundle.subject.groups.map(g => ({ ...g, color: colors.get(g.id)! }));
  return { ...bundle, subject: { ...bundle.subject, groups } };
}
