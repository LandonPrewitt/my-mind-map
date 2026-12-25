/**
 * Small custom controls for the ML/LLM visuals, replacing native range inputs and
 * plain option buttons with themed, animated versions.
 *
 * @example
 *   <Slider label="Temperature" value={t} min={0.5} max={4} step={0.5}
 *     valueText={t + "×"} onChange={setT} />
 *   <Segmented label="Bits per weight" value={bits} options={[2, 4, 8]} onChange={setBits} />
 *   <Legend items={[{ color: "var(--mint)", label: "Teacher" }]} />
 * Figures that should glide between values use useTween (./useTween.ts).
 */
import { motion } from "motion/react";
import { useId, type ReactNode } from "react";

import { cn } from "../../lib/cn";

export { Slider } from "../../components/ui/Slider";

/** A labelled row of exclusive choices with a sliding highlight behind the active one. */
export function Segmented({
  label,
  value,
  options,
  labels = options.map(String),
  onChange,
}: {
  label: ReactNode;
  value: number;
  options: number[];
  labels?: string[];
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <strong id={id} className="font-semibold">
        {label}
      </strong>
      <div
        role="group"
        aria-labelledby={id}
        className="mt-2.5 flex gap-1 rounded-card border border-line bg-canvas p-1"
      >
        {options.map((n, k) => {
          const on = value === n;
          return (
            <button
              key={n}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(n)}
              className={cn(
                "relative flex-1 cursor-pointer rounded-md py-2 text-[15px] transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                on ? "text-on-accent" : "hover:bg-accent/7 hover:text-accent",
              )}
            >
              {on && (
                <motion.span
                  layoutId={id + "-pill"}
                  transition={{ type: "spring", stiffness: 520, damping: 40 }}
                  className="absolute inset-0 rounded-md bg-accent"
                />
              )}
              <span className="relative">{labels[k]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type LegendItem = {
  color: string;
  label: ReactNode;
  /** "bar" (default) a filled block, "line" a stroke, "dot" a point. */
  mark?: "bar" | "line" | "dot";
};

/** Colour key for a figure: a swatch beside each word. */
export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
      {items.map(({ color, label, mark = "bar" }, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn(
              "inline-block",
              mark === "bar" && "h-2.5 w-4 rounded-[3px]",
              mark === "line" && "h-[3px] w-5 rounded-full",
              mark === "dot" && "size-2.5 rounded-full",
            )}
            style={{ background: color }}
          />
          {label}
        </span>
      ))}
    </span>
  );
}
