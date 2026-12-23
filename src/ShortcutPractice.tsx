import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { gridShortcuts, type ShortcutScene } from "./gridShortcuts";
import { cn } from "./lib/cn";

/** Key caps that light up as the learner presses each shortcut, on the map or inside the tour. */
export function ShortcutPractice({ scene, editable }: { scene: ShortcutScene; editable: boolean }) {
  const shortcuts = gridShortcuts[scene];
  const [tried, setTried] = useState<ReadonlySet<number>>(() => new Set());

  useEffect(() => {
    // Listen before the tour and the map, which stop some keys from travelling further.
    function onKeyDown(e: KeyboardEvent) {
      if (e.repeat || e.isComposing) return;
      const hits = shortcuts.flatMap((shortcut, i) => shortcut.matches(e) ? [i] : []);
      if (!hits.length) return;
      const inTour = e.target instanceof Element && !!e.target.closest('[aria-label="App tour"]');
      // The first Escape or Enter inside the tour is practice; the next one closes or advances it as usual.
      if (inTour && (e.key === "Escape" || e.key === "Enter") && hits.some(i => !tried.has(i))) e.preventDefault();
      // Otherwise Windows moves focus to the browser menu when Alt is released.
      if (e.key === "Alt") e.preventDefault();
      setTried(prev => new Set([...prev, ...hits]));
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [shortcuts, tried]);

  return (
    <div className="mt-3 rounded-xl bg-[#113643] px-3 py-2.5 text-[#f2fbff]">
      <ul className="m-0 list-none space-y-2 p-0">
        {shortcuts.map(({ keys, does }, i) => {
          const done = tried.has(i);
          return (
            <motion.li key={does} className="flex items-center gap-2.5"
              initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.25, delay: 0.08 * i, ease: [0.22, 1, 0.36, 1] }}>
              <span className="flex shrink-0 gap-1">
                {keys.map(key => (
                  <kbd key={key} className={cn(
                    "inline-flex h-7 min-w-7 items-center justify-center rounded-md border px-1.5 font-sans text-xs font-semibold",
                    "transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-fluid motion-reduce:transition-none",
                    done
                      ? "translate-y-0.5 border-[#98efd2] bg-[#98efd2] text-[#123746]"
                      : "border-white/35 bg-white/10 shadow-[0_2px_0_rgb(255_255_255/.25)]",
                  )}>{key}</kbd>
                ))}
              </span>
              <span className="min-w-0 flex-1 text-[13px] leading-snug">{does}</span>
              <AnimatePresence>
                {done && (
                  <motion.svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 shrink-0" fill="none"
                    stroke="#98efd2" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
                    initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }}>
                    <path d="M5 13l4 4L19 7" />
                  </motion.svg>
                )}
              </AnimatePresence>
            </motion.li>
          );
        })}
      </ul>
      <p className="mt-2.5 text-xs text-white/70">
        {editable
          ? "Press a key to light it up. Click the map first to use it for real."
          : "Press a key to light it up. This map is read-only, so editing keys do nothing on it."}
      </p>
    </div>
  );
}
