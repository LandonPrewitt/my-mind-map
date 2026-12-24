import { measureText } from "../mapFonts";
import type { MapFontId } from "../schema/appearance";

export type LabelLine = { text: string; size: number; y: number };

/** Below this zoom only the names of top-level parents are large enough to read. */
export const OVERVIEW_ZOOM = 0.16;
/** Below this zoom description buttons are too small to use, so they only show on hover. */
export const SMALL_BUTTON_ZOOM = 0.62;
/** Height in screen pixels a node's name should keep while zooming out. */
const READABLE = 12.5;
const LINE_HEIGHT = 1.08;
/** Room for the name inside a 218×64 node. */
const WIDTH = 194;
const HEIGHT = 57;

const widthOf = (text: string, font: MapFontId) => measureText(text, font) ?? text.length * 0.56;

/** Goes evenly from `near` to `far` while zooming out between two zoom levels, so nothing jumps. */
export function betweenZooms(zoom: number, [start, end]: [number, number], near: number, far: number) {
  return near + (far - near) * Math.min(1, Math.max(0, (start - zoom) / (start - end)));
}

function twoLines(name: string) {
  if (name.length <= 20) return [name];
  const at = name.lastIndexOf(" ", 18);
  return at < 0 ? [name] : [name.slice(0, at), name.slice(at + 1)];
}

/** Every way to break a name into up to three lines without splitting a word. */
function breaks(name: string): string[][] {
  const words = name.split(/\s+/);
  const join = (from: number, to?: number) => words.slice(from, to).join(" ");
  const options = [[words.join(" ")]];
  for (let i = 1; i < words.length; i++) {
    options.push([join(0, i), join(i)]);
    for (let j = i + 1; j < words.length; j++) options.push([join(0, i), join(i, j), join(j)]);
  }
  return options;
}

type Fit = { lines: string[]; size: number };
const fits = new Map<string, Fit[]>();

/** The largest size for one, two and three lines. */
function bestFits(name: string, font: MapFontId, width = WIDTH, height = HEIGHT): Fit[] {
  // The width changes once a font finishes loading, which makes this a new entry.
  const key = `${width}:${height}:${font}:${widthOf(name, font).toFixed(3)}:${name}`;
  let result = fits.get(key);
  if (!result) {
    result = [];
    for (const lines of breaks(name)) {
      const size = Math.min(
        height / (lines.length * LINE_HEIGHT),
        ...lines.map((line) => width / widthOf(line, font)),
      );
      const best = result[lines.length - 1];
      if (!best || size > best.size) result[lines.length - 1] = { lines, size };
    }
    if (fits.size > 5000) fits.clear();
    fits.set(key, result);
  }
  return result;
}

const place = (lines: string[], gap: number, size: (line: string) => number): LabelLine[] =>
  lines.map((text, i) => ({ text, size: size(text), y: (i - (lines.length - 1) / 2) * gap }));

/** The fewest lines that reach the wanted size, or the largest size that fits. */
function choose(options: Fit[], wanted: number): Fit {
  const fit = options.find((option) => option.size >= wanted)
    ?? options.reduce((a, b) => (b.size > a.size ? b : a));
  return { lines: fit.lines, size: Math.min(wanted, fit.size) };
}

/** A name written across a whole box, for parents seen from far away. */
export function fitBox(name: string, font: MapFontId, width: number, height: number, wanted: number): LabelLine[] {
  const { lines, size } = choose(bestFits(name, font, width, height), wanted);
  return place(lines, size * LINE_HEIGHT, () => size);
}

/** A node's name: its usual size up close, and as large as its box allows when zoomed out. */
export function fitLabel(name: string, font: MapFontId, zoom = 1): LabelLine[] {
  const usual = twoLines(name);
  const usualSize = usual.length > 1 ? 13.5 : 19;
  const wanted = READABLE / zoom;
  if (wanted > usualSize) {
    const { lines, size } = choose(bestFits(name, font).slice(usual.length - 1), wanted);
    if (size > usualSize) return place(lines, size * LINE_HEIGHT, () => size);
  }
  return place(usual, 15, (line) => Math.min(usualSize, 182 / widthOf(line, font)));
}
