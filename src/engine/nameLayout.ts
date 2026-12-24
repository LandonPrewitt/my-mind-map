import { measureText } from "../mapFonts";
import type { MapFontId } from "../schema/appearance";
import type { LabelLine } from "./labelFit";

/** A name at one zoom level: its lines, and the point they are aligned to. */
export type NamePlace = {
  lines: LabelLine[];
  x?: number;
  y?: number;
  align?: "middle" | "start";
  weight: number;
  /** Extra space after each letter, as a share of the text size. */
  spacing?: number;
};
export type WordPlace = { x: number; y: number; size: number };

export const splitWords = (name: string) => name.split(/\s+/).filter(Boolean);

const widths = new Map<string, number>();
// Text measured before its font arrived has the width of a fallback font.
if (typeof document !== "undefined") document.fonts?.addEventListener("loadingdone", () => widths.clear());

function widthOf(text: string, font: MapFontId, weight: number) {
  const key = `${font}:${weight}:${text}`;
  let width = widths.get(key);
  if (width === undefined) {
    width = measureText(text, font, weight) ?? text.length * 0.56;
    if (widths.size > 8000) widths.clear();
    widths.set(key, width);
  }
  return width;
}

/** Where each word of a name starts, so words can move separately when a name wraps differently. */
export function placeWords({ lines, x = 0, y = 0, align = "middle", weight, spacing = 0 }: NamePlace, font: MapFontId): WordPlace[] {
  return lines.flatMap((line) => {
    const words = splitWords(line.text);
    const width = (text: string) => (widthOf(text, font, weight) + text.length * spacing) * line.size;
    const start = align === "middle" ? x - width(words.join(" ")) / 2 : x;
    return words.map((_, i) => ({
      x: start + (i ? width(words.slice(0, i).join(" ") + " ") : 0),
      y: y + line.y,
      size: line.size,
    }));
  });
}

/** Part of the way from one place to another. Sizes are blended so that growth looks even. */
export function blendWord(from: WordPlace, to: WordPlace, share: number): WordPlace {
  const mix = (a: number, b: number) => a + (b - a) * share;
  return { x: mix(from.x, to.x), y: mix(from.y, to.y), size: from.size * (to.size / from.size) ** share };
}
