/** Relative luminance of a #rrggbb color, from 0 (black) to 1 (white). */
export function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** The light-mode map background (--bg in index.css). */
export const LIGHT_MAP_BACKGROUND = "#f4f2eb";
const LIGHT_EDGE_CONTRAST = 4.5;
const lightEdges = new Map<string, string>();

/**
 * The same hue, darkened until it stands out on the light map. Group colors are pastels
 * chosen for dark mode, so their borders almost vanish on a pale background.
 */
export function lightEdge(color: string): string {
  let edge = lightEdges.get(color);
  if (!edge) {
    edge = color;
    for (let scale = 0.95; contrastRatio(edge, LIGHT_MAP_BACKGROUND) < LIGHT_EDGE_CONTRAST; scale -= 0.05) {
      edge = "#" + [1, 3, 5]
        .map((i) => Math.round(parseInt(color.slice(i, i + 2), 16) * scale).toString(16).padStart(2, "0"))
        .join("");
    }
    lightEdges.set(color, edge);
  }
  return edge;
}

const muted = new Map<string, string>();

/** The color with three quarters of its saturation removed, for items outside the selection. */
export function mutedColor(color: string) {
  let result = muted.get(color);
  if (!result) {
    const channels = /^#[0-9a-f]{6}$/i.test(color)
      ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
      : undefined;
    if (!channels) return color;
    const gray = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    result = "#" + channels.map((c) => Math.round(gray + (c - gray) * 0.25).toString(16).padStart(2, "0")).join("");
    muted.set(color, result);
  }
  return result;
}
