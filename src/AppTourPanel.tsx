import { arrow, autoUpdate, flip, hide, offset, shift, size, useFloating } from "@floating-ui/react-dom";
import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeftIcon } from "./components/icons/arrow-left";
import { ArrowRightIcon } from "./components/icons/arrow-right";
import { CheckIcon } from "./components/icons/check";
import { CompassIcon } from "./components/icons/compass";
import { FolderPlusIcon } from "./components/icons/folder-plus";
import { MinimizeIcon } from "./components/icons/minimize";
import { Button } from "./components/ui/Button";
import { Dialog } from "./components/ui/Dialog";
import { IconButton } from "./components/ui/IconButton";
import { steps, tourHint } from "./appTour";
import { isShortcutScene } from "./gridShortcuts";
import { ShortcutPractice } from "./ShortcutPractice";
import { TourIllustration } from "./TourIllustration";

interface TourProps {
  index: number;
  small: boolean;
  setSmall: (small: boolean) => void;
  disk: boolean;
  editable: boolean;
  questionsOpen: boolean;
  questionCount: number;
  onCreate: () => void;
  onClose: () => void;
  onStep: (index: number) => void;
}

const showQuestions = ["show-questions"];

// Follow the real control as forms open, selections change and panels animate.
function useTourTarget(targets?: string[]) {
  const [target, setTarget] = useState<{ name: string; element: HTMLElement }>();
  useLayoutEffect(() => {
    if (!targets) {
      setTarget(undefined);
      return;
    }
    let active: HTMLElement | undefined;
    let frame = 0;
    let settle = 0;
    const reveal = () => active?.scrollIntoView({ block: "nearest", inline: "nearest" });
    function revealAfterLayout() {
      reveal();
      window.clearTimeout(settle);
      // Disclosures and responsive side panels can keep moving after mount.
      settle = window.setTimeout(reveal, 500);
    }
    window.addEventListener("resize", revealAfterLayout);
    const resize = new ResizeObserver(revealAfterLayout);
    function update() {
      const match = targets?.map(name => ({
        name,
        element: document.querySelector<HTMLElement>(`[data-tour-${name}]`),
      })).find(({ element }) => element?.getClientRects().length && !element.closest("[inert], [hidden]"));
      if (active === match?.element && active) return;
      active?.classList.remove("app-tour-focus");
      active = match?.element ?? undefined;
      setTarget(active && match ? { name: match.name, element: active } : undefined);
      active?.classList.add("app-tour-focus");
      resize.disconnect();
      if (active) {
        for (let parent = active.parentElement; parent; parent = parent.parentElement) {
          if (getComputedStyle(parent).overflowY === "auto") resize.observe(parent);
        }
        resize.observe(document.documentElement);
        revealAfterLayout();
      }
    }
    update();
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    });
    observer.observe(document.body, {
      childList: true, subtree: true, attributeFilter: ["inert", "hidden", "aria-expanded", ...targets.map(name => "data-tour-" + name)],
    });
    return () => {
      window.removeEventListener("resize", revealAfterLayout);
      resize.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      active?.classList.remove("app-tour-focus");
    };
  }, [targets]);
  return target;
}

function useTourPosition(element?: HTMLElement) {
  const pointer = useRef<HTMLDivElement>(null);
  const { refs, floatingStyles, placement, middlewareData, isPositioned } = useFloating({
    open: !!element,
    elements: { reference: element ?? null },
    strategy: "fixed",
    placement: "right",
    // Side panels enter with a transform, which does not trigger a resize.
    whileElementsMounted: (reference, floating, update) =>
      autoUpdate(reference, floating, update, { animationFrame: true }),
    middleware: [
      offset(17),
      flip({ padding: 10, crossAxis: false, fallbackAxisSideDirection: "end" }),
      shift({ padding: 10 }),
      size({
        padding: 10,
        apply({ elements, availableHeight }) {
          elements.floating.style.maxHeight = Math.max(100, availableHeight) + "px";
        },
      }),
      arrow({ element: pointer, padding: 18 }),
      hide(),
    ],
  });
  const edge = { right: "left", left: "right", top: "bottom", bottom: "top" }[placement.split("-")[0]]!;
  const pointerStyle = { left: middlewareData.arrow?.x, top: middlewareData.arrow?.y, [edge]: -7 };
  return { refs, floatingStyles, pointer, pointerStyle, isPositioned, clipped: middlewareData.hide?.referenceHidden };
}

export function AppTour({ index, small, setSmall, disk, editable, questionsOpen, questionCount, onStep, onCreate, onClose }: TourProps) {
  const next = useRef<HTMLButtonElement>(null);
  const step = steps[index];
  const last = index === steps.length - 1;
  const panel = useRef<HTMLElement>(null);
  const targets = step.questions && !questionsOpen ? showQuestions : step.targets;
  const target = useTourTarget(!small && (editable || !step.questions) ? targets : undefined);
  const { refs, floatingStyles, pointer, pointerStyle, isPositioned, clipped } = useTourPosition(target?.element);
  const hint = tourHint(step.scene, target?.name);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
    if (index && !small) next.current?.focus({ preventScroll: true });
  }, [index, small]);

  // These steps teach keys rather than one control, so they sit in a corner and leave the map free to try them on.
  const practice = isShortcutScene(step.scene);

  const heading = (
    <div className="flex items-center gap-2 font-sans text-sm font-semibold text-accent">
      <motion.span key={index} animate={{ rotate: [0, 68, -16, 0] }} transition={{ duration: .8 }}>
        <CompassIcon size={18} aria-hidden="true" />
      </motion.span>
      {index && !target && !last && !practice ? "Example tour" : "App tour"}
      <span className="ml-auto text-xs font-medium text-muted tabular-nums">{index + 1} of {steps.length}</span>
      {!!index && <IconButton label="Minimize tour" icon={MinimizeIcon} variant="ghost" size="sm" onClick={() => setSmall(true)} />}
    </div>
  );

  const body = (
    <>
      <div className="flex gap-1" aria-hidden="true">
        {steps.map((item, i) => (
          <span key={item.title} className={`h-1 flex-1 rounded-full transition-colors motion-reduce:transition-none ${i <= index ? "bg-accent" : "bg-line"}`} />
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <motion.div key={step.title} initial={{ opacity: 0, y: 10, rotate: -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: "spring", stiffness: 360, damping: 26 }}>
          {isShortcutScene(step.scene)
            ? <ShortcutPractice scene={step.scene} editable={editable} />
            : <TourIllustration scene={step.scene} />}
          <h2 className="mt-4 font-serif text-2xl max-[880px]:mt-2 max-[880px]:text-xl leading-tight tracking-tight">{index === 0 && editable ? "Start with a mind map" : hint?.title ?? step.title}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-muted max-[880px]:text-sm">
            {hint?.text ?? step.text}
          </p>
          {!index && !disk && <p className="mt-3 text-sm text-muted">This demo is read-only. Follow the example here or run the app locally to create maps.</p>}
          {step.scene === "ask" && editable && questionCount > 0 && <p className="mt-2 text-sm text-accent">{questionCount} {questionCount === 1 ? "question" : "questions"} on this map</p>}
        </motion.div>
      </div>
    </>
  );

  if (!index) return (
    <Dialog open title={heading} closeLabel={false} initialFocus={next} onClose={onClose} className="rounded-2xl">
      {body}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" className="mr-auto" onClick={onClose}>Skip tour</Button>
        <Button variant={disk ? "outline" : "solid"} onClick={() => onStep(1)} ref={disk ? undefined : next}>
          {editable ? "Use this map" : "Preview"}
        </Button>
        {disk && <Button variant="solid" ref={next} icon={FolderPlusIcon} onClick={onCreate}>New mind map</Button>}
      </div>
    </Dialog>
  );

  if (small) return (
    <Button variant="solid" className="fixed right-4 bottom-4 z-350 shadow-popover" icon={CompassIcon} onClick={() => setSmall(false)}>
      Resume tour
    </Button>
  );

  // Let the user scroll away without leaving an arrow pointing at unrelated content.
  const offscreen = target && clipped;
  return (
    <>
      {offscreen && (
        <Button variant="solid" className="fixed right-4 bottom-4 z-350 shadow-popover" icon={CompassIcon}
          onClick={() => target.element.scrollIntoView({ block: "center", inline: "nearest" })}>
          Return to tour step
        </Button>
      )}
      <div ref={refs.setFloating} className="z-350 w-[min(356px,100vw-24px)]"
        style={target ? { ...floatingStyles, visibility: isPositioned && !offscreen ? "visible" : "hidden" }
          : practice ? { position: "fixed", left: 24, bottom: 24, maxHeight: "calc(100dvh - 48px)" }
          : { position: "fixed", top: "50%", left: "50%", transform: "translate(-50%, -50%)", maxHeight: "calc(100dvh - 24px)" }}>
        {target && <div aria-hidden="true" ref={pointer} style={pointerStyle}
          className="absolute size-3.5 rotate-45 border border-accent bg-accent" />}
        <motion.section ref={panel} initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 25 }}
          aria-label="App tour" className="relative max-h-[inherit] overflow-auto rounded-2xl border border-line bg-surface p-4 shadow-popover max-[880px]:p-3"
          onKeyDown={event => {
            event.stopPropagation();
            if (event.key === "Escape" && !event.defaultPrevented) onClose();
            if (event.target instanceof HTMLInputElement) return;
            if (event.key === "ArrowRight") next.current?.click();
            if (event.key === "ArrowLeft") onStep(index - 1);
          }}>
          {heading}
          <div className="mt-2">{body}</div>
          {step.questions && editable && !questionsOpen && <Button size="sm" className="mt-2" onClick={() => onStep(index)}>Open Questions</Button>}
          <div className="sticky -bottom-4 max-[880px]:-bottom-3 -mx-1 mt-2 flex items-center gap-2 bg-surface py-2">
            <Button variant="ghost" onClick={onClose}>Skip tour</Button>
            <IconButton className="ml-auto" label="Back" icon={ArrowLeftIcon} onClick={() => onStep(index - 1)} />
            <Button ref={next} icon={last ? CheckIcon : ArrowRightIcon} variant="solid"
              className={last ? "" : "flex-row-reverse"} onClick={() => last ? onClose() : onStep(index + 1)}>
              {last ? "Finish" : "Next"}
            </Button>
          </div>
        </motion.section>
      </div>
    </>
  );
}
