import { createContext, useContext, useLayoutEffect, useRef, type SVGProps } from "react";
import { blendWord, placeWords, splitWords, type NamePlace, type WordPlace } from "./engine/nameLayout";
import type { MapFontId } from "./schema/appearance";

/** The map's zoom at this very moment, including the frames between two redraws. */
export function createLiveZoom() {
  const listeners = new Set<() => void>();
  return {
    zoom: 1,
    set(zoom: number) {
      if (zoom === this.zoom) return;
      this.zoom = zoom;
      for (const listener of listeners) listener();
    },
    listen(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
export const LiveZoom = createContext(createLiveZoom());

/** Text is drawn at this size and scaled, which costs far less than changing its font size. */
const DRAWN_SIZE = 20;
const REWRAP_MS = 220;

const wrapOf = (place: NamePlace) => place.weight + place.lines.map((line) => line.text).join("\n");
const transformOf = ({ x, y, size }: WordPlace) =>
  `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(size / DRAWN_SIZE).toFixed(4)})`;

type MapNameProps = Omit<SVGProps<SVGTextElement>, "name" | "font" | "ref"> & {
  name: string;
  font: MapFontId;
  /** Where the name goes at a zoom level. */
  place: (zoom: number) => NamePlace;
  /** Keeps the name ready but invisible. */
  hidden?: boolean;
  /** When a hidden name appears, its words glide here from this place. */
  appearFrom?: (zoom: number) => NamePlace;
};

/**
 * The name of a node or group. It follows the zoom on every frame without redrawing the
 * map, and when it wraps differently its words glide to their new places.
 */
export function MapName({ name, font, place, hidden = false, appearFrom, ...text }: MapNameProps) {
  const live = useContext(LiveZoom);
  const words = splitWords(name);
  const nodes = useRef<(SVGTextElement | null)[]>([]);
  const state = useRef({ name, font, hidden, wrap: "", shown: [] as WordPlace[], from: null as WordPlace[] | null, start: 0, frame: 0 });
  const update = useRef(() => {});
  const first = place(live.zoom);
  const drawn = placeWords(first, font);

  useLayoutEffect(() => {
    const s = state.current;
    // React just rewrote the attributes, so nothing below may be skipped the first time.
    let written: string[] = [];
    let weight = 0;
    const same = s.name === name && s.font === font && s.shown.length === words.length;
    if (!same || hidden) s.from = null;
    const appearing = s.hidden && !hidden && appearFrom;
    if (appearing) {
      s.shown = placeWords(appearFrom(live.zoom), font);
      s.wrap = "";
    }
    if (!same && !appearing) s.wrap = "";
    let animate = same || !!appearing;
    Object.assign(s, { name, font, hidden });

    update.current = () => {
      cancelAnimationFrame(s.frame);
      s.frame = 0;
      if (hidden) return;
      const next = place(live.zoom);
      const wrap = wrapOf(next);
      const goal = placeWords(next, font);
      const now = performance.now();
      if (wrap !== s.wrap) {
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
        s.from = animate && !still && s.shown.length === goal.length ? s.shown : null;
        s.start = now;
        s.wrap = wrap;
      }
      animate = true;
      const t = Math.min(1, (now - s.start) / REWRAP_MS);
      if (t >= 1) s.from = null;
      const { from } = s;
      const share = t * t * (3 - 2 * t);
      s.shown = from ? goal.map((word, i) => blendWord(from[i], word, share)) : goal;
      s.shown.forEach((word, i) => {
        const value = transformOf(word);
        if (value !== written[i]) nodes.current[i]?.setAttribute("transform", value);
        written[i] = value;
      });
      if (next.weight !== weight) {
        weight = next.weight;
        for (const node of nodes.current) node?.setAttribute("font-weight", String(weight));
      }
      if (from) s.frame = requestAnimationFrame(update.current);
    };
    update.current();
  });
  useLayoutEffect(() => {
    const stop = live.listen(() => update.current());
    const s = state.current;
    return () => { stop(); cancelAnimationFrame(s.frame); };
  }, [live]);

  return words.map((word, i) => (
    <text
      key={i}
      ref={(node) => { nodes.current[i] = node; }}
      data-entity-title=""
      {...text}
      fontSize={DRAWN_SIZE}
      fontWeight={first.weight}
      letterSpacing={first.spacing ? first.spacing * DRAWN_SIZE : undefined}
      transform={drawn[i] && transformOf(drawn[i])}
      // The space keeps the gap between two words part of the name for clicks. Without exact
      // shapes, browsers round letter widths and small names wobble while they grow.
      style={{ whiteSpace: "pre", textRendering: "geometricPrecision" }}
    >
      {i < words.length - 1 ? word + " " : word}
    </text>
  ));
}
