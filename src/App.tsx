import type { NodeClipboard } from "./engine/clipboard";
import { noMoves, type Moves } from "./engine/moves";
import { AnimatePresence, motion } from "motion/react";
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { renameGraph } from "./engine/renameGraph";
import { SquarePenIcon } from "./components/icons/square-pen";
import { NewGraphModal, RenameGraphModal } from "./Editor";
import { buildGraphModelWithLayout, type GraphModel } from "./engine/graphModel";
import { dissolveEmptyGroups } from "./engine/mutations";
import { withUniqueGroupColors } from "./engine/groupColors";
import { AppTour } from "./AppTourPanel";
import { afterQuestionSave, rememberTourShown, shouldShowTour, steps } from "./appTour";
import { CompassIcon } from "./components/icons/compass";
import Graph from "./Graph";
import { Notebook } from "./Notebook";
import type { DatasetBundle, Preferences, SubjectUserState } from "./schema";
import {
  cloneGraphToLocal,
  createLocalGraph,
  defaultPreferences,
  defaultSubjectState,
  listGraphs,
  loadGraphBundle,
  loadPreferences,
  loadSubjectState,
  saveGraphBundle,
  savePreferences,
  saveSubjectState,
  type CreateGraphInput,
  type GraphSummary,
  type StorageMode,
} from "./storage/api";
import { BookTextIcon } from "./components/icons/book-text";
import { CopyIcon } from "./components/icons/copy";
import { FolderPlusIcon } from "./components/icons/folder-plus";
import { LoaderCircleIcon } from "./components/icons/loader-circle";
import { MoonIcon } from "./components/icons/moon";
import { RefreshCwIcon } from "./components/icons/refresh-cw";
import { SunIcon } from "./components/icons/sun";
import type {
  AnimatedIconHandle,
  AnimatedIconProps,
} from "./components/icons/types";
import { WaypointsIcon } from "./components/icons/waypoints";
import { IconButton } from "./components/ui/IconButton";
import { Select } from "./components/ui/Select";
import { cn } from "./lib/cn";

const fluid = [0.22, 1, 0.36, 1] as const;

// The theme button's icon: sun and moon stacked, cross-fading and turning when the theme flips.
const DarkContext = createContext(false);
const ThemeIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  ({ size, className, ...props }, ref) => {
    const dark = useContext(DarkContext);
    const sun = useRef<AnimatedIconHandle>(null);
    const moon = useRef<AnimatedIconHandle>(null);
    useImperativeHandle(
      ref,
      () => ({
        startAnimation: () => (dark ? sun : moon).current?.startAnimation(),
        stopAnimation: () => {
          sun.current?.stopAnimation();
          moon.current?.stopAnimation();
        },
      }),
      [dark],
    );
    const layer =
      "col-start-1 row-start-1 transition duration-500 motion-reduce:transform-none";
    return (
      <span className={cn("inline-grid", className)} {...props}>
        <SunIcon
          ref={sun}
          size={size}
          className={cn(layer, dark ? "rotate-0 opacity-100" : "-rotate-90 scale-50 opacity-0")}
        />
        <MoonIcon
          ref={moon}
          size={size}
          className={cn(layer, dark ? "rotate-90 scale-50 opacity-0" : "rotate-0 opacity-100")}
        />
      </span>
    );
  },
);

type LoadedGraphState = {
  moves: Moves;
  slug: string;
  source: "demo" | "local";
  bundle: DatasetBundle;
  model: GraphModel;
  userState: SubjectUserState;
};

export default function App() {
  const [tourMinimized, setTourMinimized] = useState(false);
  const [tourIndex, setTourIndex] = useState(-1);
  const [clipboard, setClipboard] = useState<NodeClipboard | null>(null);
  const [graphs, setGraphs] = useState<GraphSummary[]>([]);
  const [storageMode, setStorageMode] = useState<StorageMode>("disk");
  const [prefs, setPrefs] = useState<Preferences>(defaultPreferences);
  const [prefsReady, setPrefsReady] = useState(false);
  const [activeSlug, setActiveSlug] = useState<string>("");
  const [loaded, setLoaded] = useState<LoadedGraphState | null>(null);
  const [activeTab, setActiveTab] = useState<"map" | "notebook">("map");
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(true);
  const [cloning, setCloning] = useState(false);
  const [renamingGraph, setRenamingGraph] = useState(false);
  const [creatingGraph, setCreatingGraph] = useState(false);
  const [pendingJump, setPendingJump] = useState<{
    id: string;
    nonce: number;
  } | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<{
    id: string;
    nonce: number;
  } | null>(null);

  const refreshLibrary = useCallback(async (preferredSlug?: string) => {
    const [listing, loadedPrefs] = await Promise.all([
      listGraphs(),
      loadPreferences(),
    ]);
    setGraphs(listing.graphs);
    setStorageMode(listing.storageMode);
    setPrefs(loadedPrefs);
    setPrefsReady(true);

    const targetSlug =
      preferredSlug ||
      (loadedPrefs.activeGraphSlug &&
      listing.graphs.some((g) => g.slug === loadedPrefs.activeGraphSlug)
        ? loadedPrefs.activeGraphSlug
        : listing.graphs[0]?.slug ?? "");
    setActiveSlug(targetSlug);
  }, []);

  useEffect(() => {
    refreshLibrary().catch((err) => {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    });
  }, [refreshLibrary]);

  // Apply light/dark theme class
  const isDark =
    prefs.theme === "dark" ||
    (prefs.theme === "system" &&
      (typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-color-scheme: dark)").matches));

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  // Persist preferences whenever they change after initial load
  const prefsMount = useRef(false);
  useEffect(() => {
    if (!prefsReady) return;
    if (!prefsMount.current) {
      prefsMount.current = true;
      return;
    }
    savePreferences(prefs).catch(() => {});
  }, [prefs, prefsReady]);

  // Load active mind map bundle & per-subject state
  useEffect(() => {
    if (!activeSlug) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setPendingJump(null);
    setPendingQuestion(null);
    setError("");
    setActiveTab("map");

    Promise.all([loadGraphBundle(activeSlug), loadSubjectState(activeSlug)])
      .then(async ([{ source, bundle }, userState]) => {
        const normalized = withUniqueGroupColors(dissolveEmptyGroups(bundle));
        const model = await buildGraphModelWithLayout(normalized);
        if (cancelled) return;
        setLoaded({ moves: noMoves, slug: activeSlug, source, bundle: normalized, model, userState });
        setSaved(true);
        setLoading(false);
        if (normalized !== bundle && source === "local") {
          saveGraphBundle(activeSlug, normalized, bundle)
            .then((res) => {
              if (res.ok) {
                listGraphs()
                  .then((listing) => setGraphs(listing.graphs))
                  .catch(() => {});
              }
            })
            .catch(() => {});
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSlug]);

  const handleSelectGraph = (slug: string) => {
    setActiveSlug(slug);
    setPrefs((prev) => ({ ...prev, activeGraphSlug: slug }));
  };

  const handleUpdateUserState = useCallback(
    (updater: (prev: SubjectUserState) => SubjectUserState) => {
      setLoaded((current) => {
        if (!current) return current;
        const nextState = updater(current.userState);
        saveSubjectState(current.slug, nextState)
          .then((ok) => setSaved(ok))
          .catch(() => setSaved(false));
        return { ...current, userState: nextState };
      });
    },
    [],
  );

  const handleChangeExpanded = useCallback(
    (updater: (prev: Record<string, boolean>) => Record<string, boolean>) => {
      setPrefs((prev) => ({
        ...prev,
        expandedSections: updater(prev.expandedSections),
      }));
    },
    [],
  );

  const handleNodeSaved = useCallback(() => {
    setTourIndex(index => steps[index]?.scene === "node" ? index + 1 : index);
  }, []);

  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const handleSaveBundle = useCallback(
    async (
      edited: DatasetBundle,
      moves: Moves,
    ): Promise<{ ok: boolean; errors?: string[] }> => {
      if (!loaded) return { ok: false, errors: ["No active mind map loaded."] };
      if (pending.current) return { ok: false, errors: ["Please wait for the previous save."] };
      pending.current = true;
      setBusy(true);
      try {
        const nextBundle = withUniqueGroupColors(edited);
        const nextModel = await buildGraphModelWithLayout(nextBundle);
        const res = await saveGraphBundle(loaded.slug, nextBundle, loaded.bundle);
        if (!res.ok) {
          return {
            ok: false,
            errors: res.issues.length ? res.issues : [res.error],
          };
        }
        setLoaded((prev) =>
          prev && prev.bundle === loaded.bundle
            ? { ...prev, moves, bundle: nextBundle, model: nextModel }
            : prev,
        );
        setTourIndex(index => afterQuestionSave(index, loaded.model.questions, nextModel.questions));
        if (nextBundle.subject.title !== loaded.bundle.subject.title) {
          setGraphs((prev) => prev.map((g) =>
            g.slug === loaded.slug ? { ...g, title: nextBundle.subject.title } : g,
          ));
        }
        listGraphs()
          .then((listing) => setGraphs(listing.graphs))
          .catch(() => {});
        return { ok: true };
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [loaded],
  );

  const handleCloneToLocal = async () => {
    if (!loaded || cloning) return;
    setCloning(true);
    try {
      const { slug } = await cloneGraphToLocal(loaded.slug);
      await refreshLibrary(slug);
      setPrefs((prev) => ({ ...prev, activeGraphSlug: slug }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloning(false);
    }
  };

  const handleCreateGraph = async (input: CreateGraphInput) => {
    const { slug } = await createLocalGraph(input);
    await refreshLibrary(slug);
    setCreatingGraph(false);
    if (tourIndex === 0) moveTour(1, true);
    setPrefs((prev) => ({ ...prev, activeGraphSlug: slug }));
  };

  function moveTour(index: number, editable: boolean) {
    setTourIndex(index);
    if (editable && (steps[index].scene === "node" || steps[index].questions || steps[tourIndex]?.questions)) {
      setPrefs(prev => ({ ...prev, questionsOpen: !!steps[index].questions }));
    }
  }

  const toggleTheme = () => {
    setPrefs((prev) => ({ ...prev, theme: isDark ? "light" : "dark" }));
  };

  const isMap = activeTab === "map";
  const tourReady = loaded && loaded.slug === activeSlug && isMap && !loading && !error && !creatingGraph && !renamingGraph;
  const checkedFirstUse = useRef(false);
  useLayoutEffect(() => {
    if (!tourReady || !prefsReady || checkedFirstUse.current) return;
    checkedFirstUse.current = true;
    const returningUser = prefs.tourSeen !== false || graphs.some(graph => graph.source === "local");
    if (shouldShowTour(returningUser)) {
      rememberTourShown();
      setTourIndex(0);
    }
    if (!prefs.tourSeen) setPrefs(prev => ({ ...prev, tourSeen: true }));
  }, [tourReady, prefsReady, prefs.tourSeen, graphs]);

  let view: ReactNode;
  let viewKey: string;
  const canEdit = storageMode === "disk" && loaded?.source === "local" &&
    loaded.slug === activeSlug && !loading && !error;
  if (error) {
    viewKey = "error";
    view = (
      <div className="px-4 py-12 text-center text-muted" role="alert">
        <h2 className="text-[32px] leading-tight font-semibold tracking-[-0.03em] text-ink">
          Could not load mind map
        </h2>
        <p className="mx-auto mt-3 max-w-[900px] text-[19px] text-muted">{error}</p>
      </div>
    );
  } else if (loading || !loaded) {
    viewKey = "loading";
    view = (
      <div className="grid place-items-center px-4 py-12 text-muted" role="status">
        <span className="motion-safe:animate-spin">
          <LoaderCircleIcon size={28} aria-hidden="true" />
        </span>
        <span className="sr-only">Loading mind map…</span>
      </div>
    );
  } else if (isMap) {
    viewKey = "map:" + loaded.slug;
    view = (
      <Graph
        key={loaded.slug}
        clipboard={clipboard}
        onCopyNode={setClipboard}
        model={loaded.model}
        bundle={loaded.bundle}
        canEdit={canEdit}
        busy={busy}
        moves={loaded.moves}
        onSaveBundle={handleSaveBundle}
        onNodeSaved={handleNodeSaved}
        tourScene={canEdit && !tourMinimized ? steps[tourIndex]?.scene : undefined}
        userState={loaded.userState ?? defaultSubjectState()}
        onUpdateUserState={handleUpdateUserState}
        saved={saved}
        storageMode={storageMode}
        appearance={prefs.appearance}
        onChangeAppearance={(appearance) => setPrefs((prev) => ({ ...prev, appearance }))}
        autoFocus={prefs.mapAutoFocus}
        onChangeAutoFocus={(mapAutoFocus) => setPrefs((prev) => ({ ...prev, mapAutoFocus }))}
        questionsOpen={prefs.questionsOpen}
        onChangeQuestionsOpen={(questionsOpen) => setPrefs((prev) => ({ ...prev, questionsOpen }))}
        expanded={prefs.expandedSections}
        onChangeExpanded={handleChangeExpanded}
        connectionView={prefs.connectionView}
        onChangeConnectionView={(connectionView) => setPrefs((prev) => ({ ...prev, connectionView }))}
        initialSelection={pendingJump}
        initialQuestion={pendingQuestion}
      />
    );
  } else {
    viewKey = "notebook:" + loaded.slug;
    view = (
      <Notebook
        model={loaded.model}
        onJumpToEntity={(entityId) => {
          if (window.matchMedia("(width < 881px)").matches) setPrefs(prev => ({ ...prev, questionsOpen: false }));
          setPendingJump({ id: entityId, nonce: Date.now() });
          window.scrollTo(0, 0);
          setActiveTab("map");
        }}
        onJumpToQuestion={(questionId) => {
          setPrefs((prev) => ({ ...prev, questionsOpen: true }));
          setPendingQuestion({ id: questionId, nonce: Date.now() });
          window.scrollTo(0, 0);
          setActiveTab("map");
        }}
      />
    );
  }

  const canClone = storageMode === "disk" && loaded?.source === "demo";

  return (
    <main
      className={cn(
        "lab bg-canvas font-sans text-[17px] leading-[1.48] text-ink transition-[padding] duration-300",
        isMap
          ? "flex min-h-dvh flex-col p-3 min-[881px]:h-dvh min-[881px]:min-h-[560px]"
          : "min-h-screen px-[5vw] pt-8 pb-[100px] max-[1200px]:px-[4vw] max-[1200px]:py-5",
      )}
    >
      <div className={cn("mx-auto transition-[max-width] duration-300", isMap ? "flex min-h-0 w-full max-w-full flex-1 flex-col" : "max-w-[1520px]")}>
        <header className={cn(
          "flex flex-wrap items-center justify-between gap-x-4 gap-y-3 max-[881px]:gap-2 max-[359px]:gap-x-1 font-sans tracking-normal normal-case",
          isMap ? "mb-3" : "mb-[34px]",
        )}>
          <div className="flex flex-none items-center gap-2.5 max-[881px]:mr-auto max-[881px]:text-xl max-[480px]:[&>span]:sr-only font-serif text-[26px] leading-tight tracking-[-0.045em]">
            <svg aria-hidden="true" className="size-8 text-accent" viewBox="0 0 32 32" fill="currentColor">
              <path d="M5 16h6c7 0 3-10 12-10M11 16c7 0 3 10 12 10" fill="none" stroke="currentColor" strokeWidth="2" />
              <circle cx="5" cy="16" r="4" />
              <circle cx="25" cy="6" r="4" />
              <circle cx="25" cy="26" r="4" />
            </svg>
            <span>My Mind Map</span>
          </div>
          {loaded && (
            <div className="min-w-[240px] flex-1 border-l border-line pl-4 max-[1060px]:sr-only">
              <h1 className="m-0 truncate font-serif text-[22px] leading-[1.2] font-normal tracking-[-0.03em] text-ink">
                {loaded.model.subject.title}
              </h1>
              <span className="block truncate text-[13px] leading-[1.3] text-muted">
                {loaded.model.entityById.size} nodes · {loaded.model.relationships.length} relationships
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm leading-[1.3] max-[881px]:contents">
            <nav aria-label="Views" className="flex items-center gap-0.5 rounded-card border border-line bg-surface p-[3px]">
              <IconButton
                icon={WaypointsIcon}
                label="Knowledge map"
                variant="ghost"
                tooltipSide="bottom"
                pressed={isMap}
                onClick={() => { setActiveTab("map"); window.scrollTo(0, 0); }}
              />
              <IconButton
                icon={BookTextIcon}
                label="Q&A and notes"
                variant="ghost"
                tooltipSide="bottom"
                pressed={!isMap}
                onClick={() => {
                  setPendingJump(null);
                  setPendingQuestion(null);
                  setActiveTab("notebook");
                  window.scrollTo(0, 0);
                }}
              />
            </nav>
            <AnimatePresence initial={false}>
              {canClone && (
                <motion.div
                  key="clone"
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.2, ease: fluid }}
                  className="flex"
                >
                  <IconButton
                    icon={cloning ? LoaderCircleIcon : CopyIcon}
                    label={cloning ? "Cloning…" : "Clone to edit"}
                    disabled={cloning}
                    onClick={handleCloneToLocal}
                    className={cn(cloning && "[&_svg]:motion-safe:animate-spin")}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            <Select
              aria-label="Mind map"
              value={activeSlug}
              onChange={handleSelectGraph}
              disabled={busy || graphs.length === 0}
              className="w-[min(320px,60vw)] max-[881px]:order-last max-[881px]:w-full"
              options={graphs.map((g) => ({
                value: g.slug,
                label: g.title,
                hint: g.source === "demo" ? "Demo" : undefined,
              }))}
            />
            {canEdit && (
              <IconButton
                icon={SquarePenIcon}
                label="Rename mind map"
                disabled={busy}
                onClick={() => setRenamingGraph(true)}
              />
            )}
            <IconButton
              icon={RefreshCwIcon}
              label="Rescan local mind maps"
              onClick={() => refreshLibrary(activeSlug)}
            />
            {storageMode === "disk" && (
              <IconButton
                icon={FolderPlusIcon}
                label="New mind map"
                onClick={() => setCreatingGraph(true)}
              />
            )}
            <IconButton
              icon={CompassIcon}
              label="Show app tour"
              tooltipSide="bottom"
              disabled={busy || !loaded || !!error}
              onClick={() => {
                setActiveTab("map");
                setTourMinimized(false);
                setTourIndex(0);
              }}
            />
            <DarkContext.Provider value={isDark}>
              <IconButton
                icon={ThemeIcon}
                label={isDark ? "Switch to light mode" : "Switch to dark mode"}
                onClick={toggleTheme}
              />
            </DarkContext.Provider>
          </div>
        </header>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={viewKey}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: fluid }}
            className={cn(isMap && "flex min-h-0 flex-1 flex-col")}
          >
            {view}
          </motion.div>
        </AnimatePresence>
      </div>
      {tourIndex >= 0 && tourReady && loaded && (
        <AppTour
          index={tourIndex}
          small={tourMinimized}
          setSmall={setTourMinimized}
          disk={storageMode === "disk"}
          editable={canEdit}
          questionsOpen={prefs.questionsOpen}
          questionCount={loaded.model.questions.length}
          onCreate={() => setCreatingGraph(true)}
          onStep={index => moveTour(index, canEdit)}
          onClose={() => setTourIndex(-1)}
        />
      )}
      {renamingGraph && canEdit && loaded && (
        <RenameGraphModal
          title={loaded.bundle.subject.title}
          onClose={() => setRenamingGraph(false)}
          onRename={async (title) => {
            const next = renameGraph(loaded.bundle, title);
            const result = await handleSaveBundle(next, loaded.moves);
            if (!result.ok) throw new Error(result.errors?.join(" ") || "Could not rename mind map.");
          }}
        />
      )}
      {creatingGraph && (
        <NewGraphModal
          simple={tourIndex >= 0}
          onCreate={handleCreateGraph}
          onClose={() => setCreatingGraph(false)}
        />
      )}
    </main>
  );
}
