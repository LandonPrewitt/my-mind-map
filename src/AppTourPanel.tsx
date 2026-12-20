import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon } from "./components/icons/arrow-left";
import { ArrowRightIcon } from "./components/icons/arrow-right";
import { CheckIcon } from "./components/icons/check";
import { CompassIcon } from "./components/icons/compass";
import { FolderPlusIcon } from "./components/icons/folder-plus";
import { MinimizeIcon } from "./components/icons/minimize";
import { Button } from "./components/ui/Button";
import { Dialog } from "./components/ui/Dialog";
import { IconButton } from "./components/ui/IconButton";
import { steps } from "./appTour";
import { TourIllustration } from "./TourIllustration";

interface TourProps {
  index: number;
  disk: boolean;
  editable: boolean;
  questionsOpen: boolean;
  questionCount: number;
  onCreate: () => void;
  onClose: () => void;
  onStep: (index: number) => void;
}

// The pane swaps the selected prompt for extraction tools as the user works.
function useHighlight(targets?: string[]) {
  const [naming, setNaming] = useState(false);
  useEffect(() => {
    setNaming(false);
    if (!targets) return;
    const pane = document.body;
    let active: HTMLElement | undefined;
    function update() {
      const next = targets
        ?.map(name => pane.querySelector<HTMLElement>(`[data-tour-${name}]`))
        .find(el => el?.getClientRects().length && !el.closest("[inert]"));
      if (active === next) return;
      active?.classList.remove("app-tour-focus");
      active = next ?? undefined;
      setNaming(!!active?.hasAttribute("data-tour-node-name"));
      active?.classList.add("app-tour-focus");
      active?.scrollIntoView({ block: "nearest" });
    }
    update();
    const observer = new MutationObserver(update);
    observer.observe(pane, { childList: true, subtree: true, attributeFilter: ["inert", "hidden"] });
    return () => {
      observer.disconnect();
      active?.classList.remove("app-tour-focus");
    };
  }, [targets]);
  return naming;
}

export function AppTour({ index, disk, editable, questionsOpen, questionCount, onStep, onCreate, onClose }: TourProps) {
  const [small, setSmall] = useState(false);
  const next = useRef<HTMLButtonElement>(null);
  const step = steps[index];
  const last = index === steps.length - 1;
  const panel = useRef<HTMLElement>(null);
  const naming = useHighlight(!small && (!step.questions || editable && questionsOpen) ? step.targets : undefined);
  const nameNode = step.scene === "node" && naming;
  const details = nameNode || step.scene === "properties" || step.scene === "sources";
  const grid = !nameNode && ["node", "direction", "navigate", "path"].includes(step.scene);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
    if (index && !small) next.current?.focus({ preventScroll: true });
  }, [index, small]);

  const heading = (
    <div className="flex items-center gap-2 font-sans text-sm font-semibold text-accent">
      <motion.span key={index} animate={{ rotate: [0, 68, -16, 0] }} transition={{ duration: .8 }}>
        <CompassIcon size={18} aria-hidden="true" />
      </motion.span>
      {index && !editable ? "Example tour" : "App tour"}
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
          <TourIllustration scene={step.scene} />
          <h2 className="mt-4 font-serif text-2xl max-[880px]:mt-2 max-[880px]:text-xl leading-tight tracking-tight">{index === 0 && editable ? "Start with a mind map" : nameNode ? "Give your node a name" : step.title}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-muted max-[880px]:text-sm">
            {nameNode ? "Try Gravity. Press Enter to save the name. Everything else can wait." : step.text}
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

  return (
    <motion.section layout="position" ref={panel} initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 340, damping: 25 }}
      aria-label="App tour" className={`fixed ${details ? "left-3" : "right-3"} ${grid ? "top-3 min-[881px]:top-auto min-[881px]:bottom-3" : "bottom-3"} z-350 max-h-[calc(100dvh-24px)] w-[min(356px,100vw-24px)] overflow-auto rounded-2xl border border-line bg-surface p-4 shadow-popover max-[880px]:max-h-[48dvh] max-[880px]:p-3`}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") onClose();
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
  );
}
