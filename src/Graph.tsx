import { formatTimestamp } from "./lib/dates";
import { useStableCallback } from "./lib/useStableCallback";
import { betweenZooms, fitBox, OVERVIEW_ZOOM, SMALL_BUTTON_ZOOM } from "./engine/labelFit";
import { mutedColor } from "./lib/color";
import { convertNode, hasChildren, previewNode, type NodePreview } from "./engine/nodePreview";
import { viewHistory } from "./engine/viewHistory";
import { createScrollDetector } from "./engine/wheelInput";
import { LiveZoom, MapName } from "./MapName";
import type { NamePlace } from "./engine/nameLayout";
import { easeZoom } from "./engine/smoothZoom";
import { ArrowControls } from "./ArrowControls";
import { ArrowLayer, ArrowSketchLayer, type ArrowSpot } from "./ArrowLayer";
import { ARROWS_SHORTCUT_KEY } from "./engine/arrowKeys";
import { forwardAngle } from "./engine/arrowRoutes";
import { useArrowTool } from "./useArrowTool";
import { AppearanceSettings } from "./AppearanceSettings";
import { MeaningIcon, NodeFace, Decoration, TextureDefs, borderStroke, contrast, dimmedOpacity, edgeOpacity, highlightNode, nodeOpacity, outline, lightModeStyle } from "./NodeFace";
import { estimateText, mapFonts, useMapFont } from "./mapFonts";
import type { Appearance } from "./schema/appearance";
import {
  clusterClickAction,
  doubleClickAction,
  doubleClickTarget,
  isUnconnectedPair,
  quickDeleteTarget,
  selectedEntityId,
  shouldTriggerBackspaceDelete,
  toggleConcept,
} from "./engine/selection";
import {
  DETAILS_PANEL_SHORTCUT_KEY,
  readDetailsPanelOpen,
  shouldToggleDetailsPanel,
  writeDetailsPanelOpen,
} from "./engine/panelState";
import {
  expandDescriptionAction,
  hasInlineDescription,
  panToReveal,
  promoteExpandedNode,
  pruneExpandedNodes,
  shouldTriggerExpandDescription,
  toggleExpandedNode,
} from "./engine/nodeExpansion";
import { DESCRIPTION_REACH, InlineDescriptionCard, NodeExpandButton } from "./InlineNodeDescription";
import { applySharedNode, type LibraryNode } from "./engine/sharedNodes";
import { linkNode } from "./storage/api";
import { InlineNodeTitleInput } from "./InlineNodeTitleInput";
import {
  nextDefaultNodeName,
  resolveNewNodeTitle,
  shouldTriggerInlineRename,
  type InlineTitleMode,
} from "./engine/inlineTitle";
import { copyNode, pasteNode, type NodeClipboard } from "./engine/clipboard";
import { CopyIcon } from "./components/icons/copy";
import { Button } from "./components/ui/Button";
import { noMoves, recordMove, restoreMove, type Moves, type Direction } from "./engine/moves";
import { AnimatePresence, motion } from "motion/react";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { cameraTransform, drawnMargin, overscan, useCamera } from "./useCamera";
import { useMapDrag, zoomAt, type DragConversion } from "./useMapDrag";
import { useTween } from "./useTween";
import { useGlide } from "./useGlide";
import { CompactButton, GroupHandles, resizeCursors } from "./GroupHandles";
import { canCompact, compactGroup, openSpot, stretchedGroups } from "./engine/groupShape";
import { applyPackedLayoutToBundle, packOffsets, shiftModel } from "./engine/packGroups";
import { litContainers, members, pin, place, placeNewNode, settleEdit } from "./engine/spatial";
import { Branches, EditTags, useCategories } from "./Categories";
import {
  AddQaNoteForm,
  NodeEditorForm,
  GroupEditorForm,
  RelationshipEditorForm,
} from "./Editor";
import {
  filterConnections,
  outsideFilter,
  type ConnectionFilter,
  formatTag,
  type GraphModel,
} from "./engine/graphModel";
import {
  addNodeToBundle,
  addQaOrNoteToBundle,
  addRelationshipToBundle,
  collectAttachmentFilenames,
  deleteConceptFromBundle,
  deleteRelationshipFromBundle,
  removeQaOrNoteFromBundle,
  updateConceptInBundle,
  updateEntityDefinitionInBundle,
  updateEntityNameInBundle,
  updateGroupInBundle,
  updateRelationshipInBundle,
} from "./engine/mutations";
import {
  attachNodeToQuestionInBundle,
  attachRelationshipToQuestionInBundle,
  createRelationshipId,
  isUnresolvedNode,
} from "./engine/questions";
import type { Scene } from "./TourIllustration";
import { QuestionsPane } from "./QuestionsPane";
import { connectionLayers } from "./connectionLayers";
import { findShortestPath } from "./engine/pathfinder";
import { useJourney } from "./Journey";
import {
  isQuestionAnswered,
  type Attachment,
  type ConnectionView,
  type DatasetBundle,
  type Direction as RelDirection,
  type NodeMeaning,
  type NoteItem,
  type Point,
  type Relationship,
  type Source,
  type StudyQuestion,
  type Subgroup,
  type SubjectUserState,
} from "./schema";
import { connectionAnchor, ConnectionViews, ConnectionViewSwitch } from "./ConnectionViews";
import Split from "./Split";
import { deleteAttachmentFile, type StorageMode } from "./storage/api";
import { AttachmentLightbox, AttachmentsGallery, LinksList } from "./MediaControls";
import { isVisualId, visualName } from "./visuals/catalog";
import { NodeVisual } from "./visuals/registry";
import { cn } from "./lib/cn";
import { isMac } from "./lib/platform";
import { markdownToPlainText } from "./lib/markdown";
import { Markdown } from "./components/Markdown";
import { Combobox } from "./components/ui/Combobox";
import { useConfirm } from "./components/ui/ConfirmDialog";
import { Disclosure } from "./components/ui/Disclosure";
import { IconButton } from "./components/ui/IconButton";
import { Select, type SelectItems } from "./components/ui/Select";
import { Tooltip } from "./components/ui/Tooltip";
import type { AnimatedIcon, AnimatedIconHandle } from "./components/icons/types";
import { ArrowBigRightIcon } from "./components/icons/arrow-big-right";
import { ArrowLeftIcon } from "./components/icons/arrow-left";
import { ArrowRightIcon } from "./components/icons/arrow-right";
import { CheckIcon } from "./components/icons/check";
import { ChevronRightIcon } from "./components/icons/chevron-right";
import { CircleHelpIcon } from "./components/icons/circle-help";
import { DrawArrowIcon } from "./components/icons/draw-arrow";
import { EyeIcon } from "./components/icons/eye";
import { EyeOffIcon } from "./components/icons/eye-off";
import { ExpandIcon } from "./components/icons/expand";
import { GitCompareArrowsIcon } from "./components/icons/git-compare-arrows";
import { LinkIcon } from "./components/icons/link";
import { LoaderCircleIcon } from "./components/icons/loader-circle";
import { LocateIcon } from "./components/icons/locate";
import { MaximizeIcon } from "./components/icons/maximize";
import { PanelRightCloseIcon } from "./components/icons/panel-right-close";
import { PanelRightOpenIcon } from "./components/icons/panel-right-open";
import { PlusIcon } from "./components/icons/plus";
import { RedoIcon } from "./components/icons/redo";
import { RouteIcon } from "./components/icons/route";
import { SearchIcon } from "./components/icons/search";
import { ShrinkIcon } from "./components/icons/shrink";
import { SquarePenIcon } from "./components/icons/square-pen";
import { TrashIcon } from "./components/icons/trash";
import { UndoIcon } from "./components/icons/undo";
import { XIcon } from "./components/icons/x";
import { ZoomInIcon } from "./components/icons/zoom-in";
import { ZoomOutIcon } from "./components/icons/zoom-out";
// These two legacy sheets now only hold rules for elements that other components
// (App, Split, Journey, Editor, Categories) render, some of them inside this panel.
// Delete them, and these imports, once those components are migrated.
import "./panels.css";
import "./graph.css";

const noneOpen: ReadonlySet<number> = new Set();
const symbols = { one: "→", both: "↔", none: "—" } as const;

type Camera = Point & { k: number };

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function isEditableEventTarget(target: EventTarget | null): boolean {
  return target instanceof Element && (
    !!target.closest('input,textarea,select,form,[role="textbox"],[role="dialog"],[role="alertdialog"],[role="combobox"][aria-expanded="true"],[role="listbox"],[data-inline-editing="true"]') ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function hasOpenModalDialog(): boolean {
  return !!document.querySelector('[aria-modal="true"],[role="dialog"],[role="alertdialog"]');
}

/*
 * Folio reading panel (D12). The panel re-tints the theme variables from the term's
 * group color, so every token utility inside it (text-accent, border-line, ...) and
 * every child component follows the group color in both themes.
 */
const folioTint =
  "[--ink:#322622] [--muted:#665748] [--plane:color-mix(in_srgb,var(--group-color)_6%,#fffcf7)] " +
  "[--mint:color-mix(in_srgb,var(--group-color)_46%,#18130f)] [--line:color-mix(in_srgb,var(--mint)_25%,var(--plane))] " +
  "dark:[--ink:#f7eddb] dark:[--muted:#c5b5a1] dark:[--plane:color-mix(in_srgb,var(--group-color)_6%,#141516)] " +
  "dark:[--mint:color-mix(in_srgb,var(--group-color)_68%,white)] dark:[--line:color-mix(in_srgb,var(--mint)_22%,var(--plane))]";
const eyebrow =
  "font-sans text-[11px] font-semibold leading-[1.3] tracking-[0.09em] uppercase text-accent";
const heading =
  "m-0 mt-[17px] mb-3 min-w-0 [overflow-wrap:anywhere] font-serif text-[clamp(22px,9cqi,44px)] leading-[1.1] font-normal italic tracking-[-0.03em] text-ink";
const categoryHeading = "text-[clamp(24px,7.5cqi,36px)]";
const toolCluster = "flex items-center gap-0.5 rounded-card border border-line bg-surface p-[3px] shadow-raised";
const reading = "m-0 max-w-none font-serif text-base leading-[1.65] text-ink";
const meta = "font-mono text-sm text-muted";
// Map element classes, built once: the map renders them for every node on every frame.
const boxRectClass =
  "cursor-pointer transition-[x,y,width,height,fill-opacity,stroke-opacity,stroke-width,stroke] duration-[220ms] ease-out motion-reduce:transition-none";
const HOVER_REST_MS = 70;
const boxClassDragging = "transition-opacity duration-[120ms] ease-fluid";
const boxClass =
  "transition-[opacity,transform] [transition-duration:120ms,220ms] ease-out motion-reduce:transition-opacity";
const nodeClass =
  "group/node cursor-pointer outline-none hover:opacity-100 focus-visible:opacity-100 ";
const nodeClassStill = nodeClass + "transition-opacity duration-[120ms] ease-out";
const nodeClassMoving =
  nodeClass + "transition-[opacity,transform] [transition-duration:120ms,220ms] ease-out motion-reduce:transition-opacity";

function neighborhood(model: GraphModel, conceptId: string) {
  const coords = new Map<string, Point>([[conceptId, { x: 0, y: 0 }]]);
  for (const sign of [-1, 1] as const) {
    const ids = model
      .related(conceptId)
      .filter((e) => (sign === 1 ? e.from === conceptId : e.to === conceptId))
      .map((e) => (sign === 1 ? e.to : e.from));
    ids.forEach((id, i) =>
      coords.set(id, { x: sign * 580, y: (i - (ids.length - 1) / 2) * 119 }),
    );
  }
  return coords;
}

/** The corners of every node and group box, for framing the whole map. */
function extent(model: GraphModel): Point[] {
  return [...model.points.values(), ...model.containers.flatMap(b => [
    { x: b.center.x - b.width / 2, y: b.center.y - b.height / 2 },
    { x: b.center.x + b.width / 2, y: b.center.y + b.height / 2 },
  ])];
}

function fit(
  coords: Point[],
  fallback: Point[],
  w: number,
  h: number,
  extra = 0,
) {
  const pts = coords.length ? coords : fallback;
  if (!pts.length) return { k: 1, x: w / 2, y: h / 2 };
  const xx = pts.map((p) => p.x);
  const yy = pts.map((p) => p.y);
  const x1 = Math.min(...xx);
  const x2 = Math.max(...xx);
  const y1 = Math.min(...yy);
  const y2 = Math.max(...yy);
  const k = Math.min(
    1.6,
    (w - 32) / (x2 - x1 + 324 + extra),
    (h - 36) / (y2 - y1 + 206 + extra),
  );
  return { k, x: (w - k * (x1 + x2)) / 2, y: (h - k * (y1 + y2 - 40)) / 2 };
}

/** A full-width list row that leads somewhere: text plus an animated trailing icon. */
function NavRow({
  hint,
  children,
  className,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { hint?: ReactNode }) {
  const icon = useRef<AnimatedIconHandle>(null);
  return (
    <button
      type="button"
      className={cn(
        "group/row flex w-full cursor-pointer items-center gap-2 border-t border-line py-2 text-left text-ink transition-colors",
        "hover:bg-transparent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        className,
      )}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        icon.current?.startAnimation();
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        icon.current?.stopAnimation();
      }}
      onFocus={(e) => {
        onFocus?.(e);
        icon.current?.startAnimation();
      }}
      onBlur={(e) => {
        onBlur?.(e);
        icon.current?.stopAnimation();
      }}
      {...rest}
    >
      <span className="min-w-0 flex-1">
        {children}
        {hint && <small className={cn(meta, "mt-[3px] block")}>{hint}</small>}
      </span>
      <ChevronRightIcon
        ref={icon}
        size={16}
        aria-hidden="true"
        className="shrink-0 text-muted opacity-60 transition group-hover/row:translate-x-0.5 group-hover/row:text-accent group-hover/row:opacity-100 group-focus-visible/row:opacity-100"
      />
    </button>
  );
}

export type GraphProps = {
  model: GraphModel;
  bundle: DatasetBundle;
  clipboard: NodeClipboard | null;
  onCopyNode: (clip: NodeClipboard) => void;
  canEdit: boolean;
  busy: boolean;
  moves: Moves;
  onNodeSaved: () => void;
  onSaveBundle: (
    nextBundle: DatasetBundle,
    moves: Moves,
  ) => Promise<{ ok: boolean; errors?: string[] }>;
  userState: SubjectUserState;
  onUpdateUserState: (
    updater: (prev: SubjectUserState) => SubjectUserState,
  ) => void;
  saved: boolean;
  storageMode: StorageMode;
  appearance: Appearance;
  onChangeAppearance: (appearance: Appearance) => void;
  autoFocus: boolean;
  onChangeAutoFocus: (enabled: boolean) => void;
  tourScene?: Scene;
  questionsOpen: boolean;
  onChangeQuestionsOpen: (open: boolean) => void;
  expanded: Record<string, boolean>;
  onChangeExpanded: (
    updater: (prev: Record<string, boolean>) => Record<string, boolean>,
  ) => void;
  connectionView: ConnectionView;
  onChangeConnectionView: (view: ConnectionView) => void;
  initialSelection?: { id: string; nonce: number } | null;
  initialQuestion?: { id: string; nonce: number } | null;
};

type EditorMode =
  | null
  | { kind: "edit-concept"; conceptId: string; selectName?: boolean }
  | { kind: "edit-group"; groupId: string }
  | { kind: "add-rel"; fromId?: string; fixedTo?: string }
  | { kind: "edit-rel"; rel: Relationship }
  | { kind: "add-qa-note"; entityId: string; entityName: string };

export default function Graph({
  model,
  bundle,
  clipboard,
  onCopyNode,
  canEdit,
  busy,
  moves,
  onSaveBundle: persist,
  onNodeSaved,
  userState,
  onUpdateUserState,
  saved,
  storageMode,
  appearance,
  onChangeAppearance,
  autoFocus,
  onChangeAutoFocus,
  tourScene,
  questionsOpen,
  onChangeQuestionsOpen,
  expanded,
  onChangeExpanded,
  connectionView,
  onChangeConnectionView,
  initialSelection,
  initialQuestion,
}: GraphProps) {
  const mapFont = useMapFont(appearance.font);
  const [surface, bindSurface] = useState<HTMLDivElement | null>(null);
  const [size, resize] = useState({ w: 1200, h: 830 });
  const camera = useCamera();
  const { cam, camRef, move, track } = camera;
  const [chosen, choose] = useState("");
  // Keep the displayed neighborhood independent of the inspected concept.
  const [focus, isolate] = useState("");
  const [group, setGroup] = useState(-1);
  const [query, search] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [tag, setTag] = useState("");
  const [pathMode, setPathMode] = useState(false);
  // Several nodes and groups picked with the selection box. While they are, `chosen` and `tag`
  // stay empty, so actions for a single item have nothing to act on.
  const [boxed, setBoxed] = useState<string[]>([]);
  const multi = useMemo(
    () => chosen || tag || focus || pathMode ? [] : boxed.filter((id) => model.entityById.has(id)),
    [boxed, chosen, tag, focus, pathMode, model],
  );
  const multiSet = useMemo(() => new Set(multi.flatMap((id) => [...members(model, id)])), [multi, model]);
  useEffect(() => {
    if (boxed.length && !multi.length) setBoxed([]);
  }, [boxed, multi]);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [armed, arm] = useState("");
  const [hover, setHover] = useState("");
  const hoverTimer = useRef(0);
  const peek = useCallback((id: string) => {
    window.clearTimeout(hoverTimer.current);
    setHover(id);
  }, []);
  /** Hovering dims the rest of the map, so wait until the pointer rests instead of redrawing for every node it crosses. */
  const peekSoon = useCallback((id: string) => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHover(id), HOVER_REST_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  const [pathFrom, setPathFrom] = useState("");
  const [pathTo, setPathTo] = useState("");
  const [pathDirectedOnly, setPathDirectedOnly] = useState(false);
  const [selectedQuestionId, setSelectedQuestionId] = useState(initialQuestion?.id ?? "");
  const [editorMode, setEditorMode] = useState<EditorMode>(null);
  const [inlineTitleEdit, setInlineTitleEdit] = useState<{
    id: string;
    initialValue: string;
    fallback: string;
    mode: InlineTitleMode;
  } | null>(null);
  const [panelOpen, setPanelOpen] = useState(() => readDetailsPanelOpen());
  const [expandedNodes, setExpandedNodes] = useState<string[]>([]);
  const expandedNodeSet = useMemo(() => new Set(expandedNodes), [expandedNodes]);
  const toggleNodeDescription = useCallback((id: string) => {
    setExpandedNodes((prev) => toggleExpandedNode(prev, id));
  }, []);
  // Nodes whose first description is being written; their cards open straight in the editor.
  const [writingNodes, setWritingNodes] = useState<ReadonlySet<string>>(() => new Set());
  const writeNodeDescription = useCallback((id: string) => {
    setWritingNodes((prev) => new Set(prev).add(id));
    setExpandedNodes((prev) => prev.includes(id) ? promoteExpandedNode(prev, id) : [...prev, id]);
  }, []);
  const closeEmptyDescription = useCallback((id: string) => {
    setWritingNodes((prev) => new Set([...prev].filter((other) => other !== id)));
    setExpandedNodes((prev) => prev.filter((other) => other !== id));
  }, []);
  const promoteNodeDescription = useCallback((id: string) => {
    setExpandedNodes((prev) => promoteExpandedNode(prev, id));
  }, []);
  const clearHover = useCallback(() => peek(""), [peek]);

  useEffect(() => {
    setExpandedNodes([]);
    setWritingNodes(new Set());
    setInlineTitleEdit(null);
  }, [model.subject.slug]);

  useEffect(() => {
    setExpandedNodes((prev) => {
      const next = pruneExpandedNodes(prev, model.entityById, writingNodes);
      return next === prev ? prev : [...next];
    });
    // Once a first description is saved, its card behaves like any other.
    setWritingNodes((prev) => {
      const next = [...prev].filter((id) => model.entityById.has(id) && !hasInlineDescription(model.entityById.get(id)));
      return next.length === prev.size ? prev : new Set(next);
    });
  }, [model.entityById]);

  useEffect(() => {
    writeDetailsPanelOpen(panelOpen);
  }, [panelOpen]);

  useEffect(() => {
    if (editorMode) setPanelOpen(true);
  }, [editorMode]);

  function showDetails(openPanel = false) {
    if (openPanel) setPanelOpen(true);
    if ((openPanel || panelOpen) && questionsOpen && window.matchMedia("(width < 881px)").matches) {
      onChangeQuestionsOpen(false);
    }
  }

  const selectedQuestion = useMemo(
    () => model.questions.find((q) => q.id === selectedQuestionId),
    [model.questions, selectedQuestionId],
  );
  const questionNodeSet = useMemo(
    () => new Set(selectedQuestion?.nodeIds ?? []),
    [selectedQuestion],
  );
  const questionHighlightOn =
    questionsOpen && questionNodeSet.size > 0 && !pathMode && !tag;
  const openQuestionCount = useMemo(
    () => model.questions.filter((q) => !isQuestionAnswered(q)).length,
    [model.questions],
  );
  const second = editorMode?.kind === "add-rel" ? editorMode.fixedTo ?? "" : "";
  function clearPair() {
    if (second) setEditorMode(null);
  }
  // Open relationship explanations, valid only for the panel they were opened in.
  const [openRelations, setOpenRelations] = useState<{ panel: string; ids: ReadonlySet<number> }>(
    () => ({ panel: "", ids: new Set() }),
  );
  const revealTimer = useRef(0);
  const [lightbox, setLightbox] = useState<{
    attachments: Attachment[];
    index: number;
  } | null>(null);
  const [largeVisual, setLargeVisual] = useState("");
  // Groups opened in the map overview; kept while visiting a node so the list is as you left it.
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const confirm = useConfirm();

  function cleanupRemovedAttachments(prevBundle: DatasetBundle, nextBundle: DatasetBundle) {
    if (storageMode !== "disk") return;
    const before = collectAttachmentFilenames(prevBundle);
    if (before.size === 0) return;
    const after = collectAttachmentFilenames(nextBundle);
    for (const filename of before) {
      if (!after.has(filename)) {
        void deleteAttachmentFile(model.subject.slug, filename);
      }
    }
  }

  /*
   * Camera glide: programmatic view changes (fit, overview, back, zoom buttons) ease
   * to their target instead of jumping. Pointer panning, pinching and resizing stay
   * direct. A change that swaps the layout (entering or leaving the focused view) jumps
   * and cross-fades instead, since the old and new positions are unrelated.
   */
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const glideFrame = useRef(0);
  const glideTarget = useRef<Camera | null>(null);
  const wheelZoom = useRef<{ k: number; speed: number; x: number; y: number } | null>(null);
  function stopGlide() {
    wheelZoom.current = null;
    if (glideFrame.current) cancelAnimationFrame(glideFrame.current);
    glideFrame.current = 0;
    glideTarget.current = null;
  }
  function glide(target: Camera, instant = false) {
    stopGlide();
    const from = camRef.current;
    if (
      instant ||
      prefersReducedMotion() ||
      (Math.abs(from.x - target.x) < 0.5 && Math.abs(from.y - target.y) < 0.5 && Math.abs(from.k - target.k) < 1e-4)
    ) {
      move(target);
      return;
    }
    glideTarget.current = target;
    const start = performance.now();
    const duration = 260;
    const tick = (now: number) => {
      const goal = glideTarget.current;
      if (!goal) return;
      const { w, h } = sizeRef.current;
      const t = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      // Interpolate the world point at the view center and the zoom (geometrically).
      const ax = (w / 2 - from.x) / from.k, ay = (h / 2 - from.y) / from.k;
      const bx = (w / 2 - goal.x) / goal.k, by = (h / 2 - goal.y) / goal.k;
      const k = from.k * Math.pow(goal.k / from.k, e);
      const cx = ax + (bx - ax) * e, cy = ay + (by - ay) * e;
      if (t >= 1) {
        glideFrame.current = 0;
        glideTarget.current = null;
        move(goal);
        return;
      }
      track({ k, x: w / 2 - cx * k, y: h / 2 - cy * k }, sizeRef.current);
      glideFrame.current = requestAnimationFrame(tick);
    };
    glideFrame.current = requestAnimationFrame(tick);
  }
  useEffect(() => () => cancelAnimationFrame(glideFrame.current), []);

  const [connectionFilter, setConnectionFilter] = useState<ConnectionFilter>("all");
  const [edit, setEdit] = useState<{ owner: EditorMode; draft: NodePreview }>();
  const onPreview = useMemo(() => (draft: NodePreview) => setEdit({ owner: editorMode, draft }), [editorMode]);
  // Outgoing animated panels can remain mounted after the editor changes.
  const draft = edit && edit.owner === editorMode ? edit.draft : undefined;
  const live = useMemo(() => previewNode(bundle, model, draft, insertionPoint), [bundle, model, draft]);
  /*
   * Packed view: a temporary layout that moves each top-level group (and each ungrouped
   * node) as one piece into a tight block. It only changes what the map shows; saved
   * positions stay as they are, and turning it off eases every group back. The view's
   * width-to-height ratio is fixed when packing starts, so resizing doesn't reshuffle.
   */
  const [packAspect, setPackAspect] = useState(0);
  const keptPackedBundle = useRef<DatasetBundle | null>(null);
  const packAccepted = keptPackedBundle.current === bundle;
  const packed = packAspect > 0 && !packAccepted;
  const offsets = useMemo(() => packed ? packOffsets(live, packAspect) : undefined, [live, packAspect]);
  // Where the map is heading: camera framing and links use it right away.
  const layout = useMemo(() => offsets ? shiftModel(live, offsets) : live, [live, offsets]);
  // What the map draws: groups ease between the saved and packed places.
  const lastOffsets = useRef(offsets);
  if (packAccepted) lastOffsets.current = undefined;
  else if (offsets) lastOffsets.current = offsets;
  const packProgress = useTween(packed ? 1 : 0, 520);
  const arrangement = useGlide(live);
  const packMoving = packProgress !== (packed ? 1 : 0) || arrangement.gliding;
  const display = useMemo(
    () => lastOffsets.current ? shiftModel(live, lastOffsets.current, packProgress) : arrangement.drawn,
    [live, offsets, packProgress, arrangement.drawn],
  );
  const allPoints = useMemo(() => extent(layout), [layout]);
  const mapModel = useMemo(() => filterConnections(layout, connectionFilter), [layout, connectionFilter]);
  const pathResult = useMemo(
    () =>
      pathMode
        ? findShortestPath(mapModel, pathFrom, pathTo, pathDirectedOnly)
        : ({ kind: "idle" } as const),
    [mapModel, pathMode, pathFrom, pathTo, pathDirectedOnly],
  );

  const pathNodeSet = useMemo(() => {
    const s = new Set<string>();
    if (!pathMode) return s;
    if (pathResult.kind === "found") {
      s.add(pathResult.fromId);
      s.add(pathResult.toId);
      for (const id of pathResult.nodeIds) s.add(id);
    } else if (pathResult.kind === "contained") {
      for (const id of pathResult.hierarchyIds) s.add(id);
    } else {
      if (pathFrom) s.add(pathFrom);
      if (pathTo) s.add(pathTo);
    }
    return s;
  }, [pathMode, pathResult, pathFrom, pathTo]);

  const pathEdgeIndex = useMemo(() => {
    const m = new Map<Relationship, number>();
    if (pathResult.kind === "found") {
      pathResult.steps.forEach((step, idx) => m.set(step.edge, idx + 1));
    }
    return m;
  }, [pathResult]);

  const pathOptions = useMemo<SelectItems>(
    () => [
      {
        label: "Groups & subgroups",
        options: model.containers.map((box) => ({ value: box.id, label: box.name, depth: box.depth })),
      },
      ...model.concepts.filter((c) => !c.groupId).map((c) => ({ value: c.id, label: c.name })),
      ...model.groups.map((grp) => ({
        label: grp.name,
        options: grp.concepts.map((c) => ({ value: c.id, label: c.name })),
      })),
    ],
    [model],
  );

  const previousView = useRef<{ cam: typeof cam; id: string } | null>(null);
  const [history] = useState(() => viewHistory<ReturnType<typeof snapshot>>());
  const [, refreshHistory] = useState(0);
  const historyBundle = useRef(bundle);
  const restoreScroll = useRef<number | null>(null);
  const inspector = useRef<HTMLDivElement>(null);
  const [saveError, setSaveError] = useState("");
  async function onSaveBundle(next: DatasetBundle, nextMoves = moves) {
    setSaveError("");
    try {
      const result = await persist(next, nextMoves);
      if (!result.ok) setSaveError(result.errors?.join(" ") || "Could not save changes.");
      return result;
    } catch (error) {
      setSaveError(String(error));
      return { ok: false, errors: [String(error)] };
    }
  }
  function trackInput(next: Camera) {
    // A selection can change before the deferred render records the new view.
    if (history.current) history.current.cam = next;
    track(next, sizeRef.current);
  }
  const morphTimer = useRef(0);
  const [morph, setMorph] = useState<DragConversion | null>(null);
  function triggerMorph(conversion: DragConversion) {
    window.clearTimeout(morphTimer.current);
    setMorph(conversion);
    morphTimer.current = window.setTimeout(() => setMorph(null), 360);
  }
  useEffect(() => () => window.clearTimeout(morphTimer.current), []);

  const fitScale = useMemo(() => fit(allPoints, [], size.w, size.h, 110).k, [allPoints, size]);
  const drawingArrows = useRef(false);
  const gesture = useMapDrag(model, bundle, canEdit && !busy && !packed && !pathMode && !focus && (!editorMode || !!second),
    camRef, fitScale, trackInput, next => onSaveBundle(next, recordMove(moves, bundle)), triggerMorph,
    { selection: multi, boxModel: pathMode || focus || drawingArrows.current ? null : display, onCover: previewBoxed, onSelect: selectBoxed, spaceHeld });
  const arrows = useArrowTool({
    bundle, canEdit, busy, blocked: pathMode || !!focus || !!editorMode,
    prepare: () => {
      if (focus) overview();
      setPathMode(false);
      setEditorMode(null);
      clearSelection();
    },
    save: (next) => onSaveBundle(next),
    isDragging: () => !!gesture.drag.current,
    shortcutState: (e) => ({
      isDragging: !!gesture.drag.current,
      hasModal: hasOpenModalDialog(),
      isEditableTarget: isEditableEventTarget(e.target),
    }),
    toMap: (clientX, clientY) => {
      const { left, top } = surface!.getBoundingClientRect(), { x, y, k } = camRef.current;
      return { x: (clientX - left - x) / k, y: (clientY - top - y) / k };
    },
  });
  drawingArrows.current = arrows.on;
  const arrowSpot = useRef<ArrowSpot>({});
  // Only one thing is selected at a time.
  const otherSelected = !!chosen || !!tag || boxed.length > 0;
  useEffect(() => {
    if (otherSelected) arrows.select("");
  }, [otherSelected]);
  const selectArrow = useStableCallback((id: string) => {
    clearSelection();
    arrows.select(id);
  });
  const canModifyMap = canEdit && !busy && !packed && !editorMode && !gesture.preview;
  const canKeepPacked = packed && canEdit && !editorMode && !gesture.preview && !!offsets;
  async function keepPackedLayout() {
    if (!canKeepPacked || busy || !offsets) return;
    const next = applyPackedLayoutToBundle(bundle, model, offsets);
    keptPackedBundle.current = next;
    const res = await onSaveBundle(next, recordMove(moves, bundle));
    if (!res.ok) {
      keptPackedBundle.current = null;
      return;
    }
    lastOffsets.current = undefined;
    setPackAspect(0);
  }
  function step(direction: Direction) {
    if (!canModifyMap || gesture.drag.current) return;
    const restored = restoreMove(moves, direction, bundle);
    if (restored) void glideTo(restored.bundle, restored.moves);
  }
  /** Saves a new arrangement and eases the map into it. */
  async function glideTo(next: DatasetBundle, nextMoves: Moves) {
    arrangement.arm(live);
    if (!(await onSaveBundle(next, nextMoves)).ok) arrangement.arm(null);
  }

  const [notice, setNotice] = useState<{ message: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const selectedGroupId = tag.startsWith("@") && model.entityById.get(tag.slice(1))?.kind === "group"
    ? tag.slice(1)
    : !tag && model.entityById.get(chosen)?.kind === "group" ? chosen : "";
  useEffect(() => {
    if (tag.startsWith("@")) {
      const id = tag.slice(1);
      if (model.entityById.get(id)?.kind === "concept") {
        setTag("");
        choose(id);
      }
    } else if (!tag && chosen && model.entityById.get(chosen)?.kind === "group") {
      setTag("@" + chosen);
      choose("");
    }
  }, [model, tag, chosen]);
  // The selected group can be resized and gathered wherever nodes can be moved.
  const shapedGroupId = canEdit && !packed && !pathMode && !focus && (!editorMode || !!second) ? selectedGroupId : "";
  const compactable = useMemo(() => !!shapedGroupId && canCompact(model, shapedGroupId), [model, shapedGroupId]);
  function compactSelection() {
    if (!compactable || !canModifyMap || gesture.drag.current) return;
    void glideTo(compactGroup(bundle, model, shapedGroupId), recordMove(moves, bundle));
  }
  const panelTag = tag || (selectedGroupId ? "@" + selectedGroupId : "");
  const copyId = selectedEntityId(chosen, tag, selectedGroupId);
  const canCopy = !!copyId && !pathMode && !editorMode && !busy && !gesture.preview;
  const canDelete = canModifyMap && !pathMode && !!copyId && model.entityById.has(copyId);
  const deleteTarget = quickDeleteTarget(copyId, model.entityById, {
    canDelete,
    isInlineTitleEditing: !!inlineTitleEdit,
  });
  function copySelection() {
    if (!canCopy || gesture.drag.current) return;
    try {
      const clip = copyNode(bundle, model, copyId);
      onCopyNode(clip);
      setSaveError("");
      setNotice({ message: "Copied “" + clip.name + "”. Paste it into any editable graph." });
    } catch (error) {
      setSaveError(String(error));
    }
  }

  async function pasteSelection() {
    if (!clipboard || !canModifyMap || gesture.drag.current) return;
    setNotice(null);
    const { w, h } = sizeRef.current;
    const { x, y, k } = (focus && previousView.current?.cam) || camRef.current;
    try {
      const pasted = pasteNode(bundle, model, clipboard, { x: (w / 2 - x) / k, y: (h / 2 - y) / k });
      if (!(await onSaveBundle(pasted.bundle, noMoves)).ok) return;
      search("");
      setGroup(-1);
      selectEdited(pasted.id, clipboard.isGroup, pasted.center);
      setNotice({ message: "Pasted “" + clipboard.name + "”." });
    } catch (error) {
      setSaveError(String(error));
    }
  }

  async function deleteSelection() {
    if (!canDelete || gesture.drag.current) return;
    const entity = model.entityById.get(copyId);
    if (!entity) return;
    const isGroup = entity.kind === "group";
    const ok = await confirm({
      title: `Delete “${entity.name}”?`,
      message: isGroup
        ? "Child items stay on the map."
        : model.related(entity.id).length > 0
          ? "Its links will be removed too."
          : undefined,
      confirmLabel: "Delete",
      danger: true,
      compact: true,
      confirmKeys: ["Backspace", "Enter"],
    });
    if (!ok) return;
    const pinned = pin(bundle, model);
    const nextBundle = isGroup
      ? convertNode(pinned, model, entity.id, true)
      : settleEdit(deleteConceptFromBundle(pinned, entity.id), model, entity.id);
    const result = await onSaveBundle(nextBundle, noMoves);
    if (result.ok) {
      cleanupRemovedAttachments(bundle, nextBundle);
      setGroup(-1);
      selectEdited("", false);
    }
  }

  // copyId is the selected node or group, so both get the same shortcuts.
  const expandAction = expandDescriptionAction(
    model.entityById.get(copyId),
    canModifyMap && !pathMode && !inlineTitleEdit,
  );
  const renameTargetId =
    canModifyMap &&
    !pathMode &&
    !inlineTitleEdit &&
    model.entityById.has(copyId)
      ? copyId
      : "";

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    function onSearchShortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || gesture.drag.current || hasOpenModalDialog()) return;
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isEditableEventTarget(e.target)
      ) {
        e.preventDefault();
        if (searchOpen) searchInput.current?.focus();
        else setSearchOpen(true);
        return;
      }
      if (
        searchOpen &&
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector('[aria-modal="true"], [role="dialog"], [role="listbox"], [role="combobox"][aria-expanded="true"]') &&
        !(e.target instanceof Element && e.target.closest('[data-inline-editing="true"]'))
      ) {
        e.preventDefault();
        setSearchOpen(false);
      }
    }
    window.addEventListener("keydown", onSearchShortcut);
    return () => window.removeEventListener("keydown", onSearchShortcut);
  }, [gesture.drag, searchOpen]);

  useEffect(() => {
    function onTogglePanelShortcut(e: KeyboardEvent) {
      if (!shouldToggleDetailsPanel(e, {
        isDragging: !!gesture.drag.current,
        hasModal: hasOpenModalDialog(),
        isEditableTarget: isEditableEventTarget(e.target),
      })) return;
      e.preventDefault();
      setPanelOpen((open) => !open);
    }
    window.addEventListener("keydown", onTogglePanelShortcut);
    return () => window.removeEventListener("keydown", onTogglePanelShortcut);
  }, [gesture.drag]);

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      const isEditableTarget = isEditableEventTarget(e.target);
      const hasDialog = hasOpenModalDialog();
      if (shouldTriggerExpandDescription(e, {
        canExpand: !!expandAction,
        isDragging: !!gesture.drag.current,
        hasModal: hasDialog,
        isEditableTarget,
      })) {
        e.preventDefault();
        if (expandAction === "write") writeNodeDescription(copyId);
        else toggleNodeDescription(copyId);
        return;
      }
      if (shouldTriggerInlineRename(e, {
        canRename: !!renameTargetId,
        isDragging: !!gesture.drag.current,
        hasModal: hasDialog,
        isEditableTarget,
      })) {
        e.preventDefault();
        startInlineTitleRename(renameTargetId);
        return;
      }
      if (!canModifyMap && !canCopy) return;
      if (shouldTriggerBackspaceDelete(e, {
        canDelete,
        isDragging: !!gesture.drag.current,
        hasModal: hasDialog,
        isEditableTarget,
      })) {
        e.preventDefault();
        void deleteSelection();
        return;
      }
      if (e.defaultPrevented || e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey) ||
          gesture.drag.current || document.querySelector('[aria-modal="true"]') || isEditableTarget) return;
      const key = e.key.toLowerCase();
      if (!e.shiftKey && !e.repeat && !window.getSelection()?.toString()) {
        if (key === "c" && canCopy) {
          e.preventDefault();
          copySelection();
          return;
        }
        if (key === "v" && clipboard && canModifyMap) {
          e.preventDefault();
          void pasteSelection();
          return;
        }
      }
      if (!canModifyMap) return;
      const direction = key === "z" ? (e.shiftKey ? "redo" : "undo")
        : key === "y" && e.ctrlKey && !e.shiftKey ? "redo" : null;
      if (!direction || !moves[direction].length) return;
      e.preventDefault();
      step(direction);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });

  // Hold Space to drag the map, wherever the drag starts.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== " " || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || isEditableEventTarget(e.target)) return;
      setSpaceHeld(true);
      const target = e.target as Element;
      // A focused button still gets its Space press. A node only does if the keyboard moved
      // focus there; one that was just clicked would otherwise be picked again.
      const button = target.closest?.('button,a,summary,[role="button"],[role="switch"],[role="slider"]');
      if (button && !(button.matches("[data-concept],[data-arrow]") && !button.matches(":focus-visible"))) return;
      if (!button && target !== document.body && !surface?.contains(target)) return;
      e.preventDefault();
      e.stopPropagation();
    }
    const release = (e: Event) => {
      if (!(e instanceof KeyboardEvent) || e.key === " ") setSpaceHeld(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", release, true);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", release, true);
      window.removeEventListener("blur", release);
    };
  }, [surface]);

  useEffect(() => {
    if ((!second && !multi.length && expandedNodes.length === 0) || busy) return;
    function onEscape(e: KeyboardEvent) {
      if (
        e.key !== "Escape" ||
        e.defaultPrevented ||
        e.isComposing ||
        gesture.drag.current ||
        document.querySelector('[aria-modal="true"], [role="dialog"], [role="listbox"], [role="combobox"][aria-expanded="true"]')
      ) return;
      if (e.target instanceof Element && e.target.closest('[data-inline-editing="true"]')) return;
      if (e.target instanceof Element && e.target.closest('[role="combobox"]') && query) return;
      e.preventDefault();
      if (second) clearPair();
      else if (multi.length) setBoxed([]);
      else {
        setExpandedNodes([]);
        setWritingNodes(new Set());
      }
    }
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [second, multi.length, expandedNodes.length, busy, query]);
  const { preview } = gesture;
  function bounds(id: string) {
    const b = display.boundsById.get(id);
    if (!b) return;
    const { center, width, height } = gesture.boxOf({ id, center: b.center, width: b.halfW * 2, height: b.halfH * 2 });
    return { center, halfW: width / 2, halfH: height / 2 };
  }


  function insertionPoint(parent: string): Point {
    const box = model.containers.find(b => b.id === parent);
    const free = openSpot(model, parent);
    if (free) return free;
    if (box) return { x: box.center.x, y: box.center.y + (hasChildren(model, parent) ? box.height / 2 + 58 : 16) };
    return {
      x: model.points.size || model.containers.length ? Math.max(...extent(model).map(p => p.x)) + 300 : 0,
      y: (sizeRef.current.h / 2 - camRef.current.y) / camRef.current.k,
    };
  }

  const editEntity = useStableCallback((id: string) => {
    exploreNode(id, false);
    setEditorMode(model.conceptById.has(id) ? { kind: "edit-concept", conceptId: id } : { kind: "edit-group", groupId: id });
  });
  const jumpToEntity = useStableCallback((id: string) => exploreNode(id, false));
  const closeQuestions = useStableCallback(() => onChangeQuestionsOpen(false));
  const createNodeFromQuestion = useStableCallback(handleCreateNodeFromQuestion);
  const createRelationshipFromQuestion = useStableCallback(handleCreateRelationshipFromQuestion);
  const saveFromQuestions = useStableCallback((next: DatasetBundle) => onSaveBundle(next));

  function selectEdited(id: string, isGroup: boolean, center?: Point) {
    history.reset();
    setEditorMode(null);
    const wasFocused = !!focus;
    isolate("");
    setPathMode(false);
    peek("");
    choose(isGroup ? "" : id);
    arm("");
    setTag(isGroup && id ? "@" + id : "");
    const c = camRef.current, { w, h } = sizeRef.current;
    if (center) glide({ ...c, x: w / 2 - center.x * c.k, y: h / 2 - center.y * c.k }, wasFocused);
  }

  const emptyClicks = useRef(0);
  const firstNode = useRef({ id: "", moved: false, onTitle: false });
  const clickCount = useRef(0);
  async function createConceptAt(
    point: Point,
    options?: { groupId?: string; center?: boolean },
  ) {
    const groupId = options?.groupId ?? "";
    const fallback = nextDefaultNodeName(model.concepts.map((c) => c.name));
    const { bundle: next, id } = addNodeToBundle(pin(bundle, model), {
      name: fallback,
      definition: "",
      groupId,
      aliases: [],
      parentTags: [],
      sources: [],
    }, "concept");
    const placed = placeNewNode(next, model, id, groupId, point);
    if ((await onSaveBundle(placed, noMoves)).ok) {
      selectEdited(id, false, options?.center ? placed.layout?.positions?.[id] : undefined);
      setInlineTitleEdit({ id, initialValue: "", fallback, mode: "create" });
    }
  }

  function startInlineTitleRename(id: string) {
    const entity = model.entityById.get(id);
    if (!entity || !canModifyMap) return;
    setInlineTitleEdit({
      id,
      initialValue: entity.name,
      fallback: entity.name,
      mode: "rename",
    });
  }

  async function commitInlineTitle(
    edit: { id: string; fallback: string; mode: InlineTitleMode },
    draft: string,
  ) {
    setInlineTitleEdit((cur) => (cur?.id === edit.id ? null : cur));
    const nextName = resolveNewNodeTitle(draft, edit.fallback);
    if (nextName === edit.fallback) {
      if (edit.mode === "create") onNodeSaved();
      return;
    }
    const nextBundle = updateEntityNameInBundle(bundle, edit.id, nextName);
    const res = await onSaveBundle(nextBundle);
    if (res.ok) onNodeSaved();
  }

  const namingContext = useMemo(
    () => ({ slug: model.subject.slug, takenNames: model.concepts.map((c) => c.name) }),
    [model],
  );

  /** Turn a node on this map into a node from another map; edits then reach both. */
  async function reuseNode(target: DatasetBundle, id: string, source: LibraryNode) {
    try {
      const { sharedId, content } = await linkNode(source.places[0]);
      return await onSaveBundle(applySharedNode(target, id, sharedId, content), noMoves);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setSaveError(message);
      return { ok: false, errors: [message] };
    }
  }

  function cancelInlineTitle(id: string) {
    setInlineTitleEdit((cur) => (cur?.id === id ? null : cur));
  }

  function spawnPointNear(linkedNodeIds: string[], targetGroupId: string): Point {
    if (targetGroupId) return insertionPoint(targetGroupId);
    const pts = linkedNodeIds
      .map((id) => model.boundsById.get(id)?.center ?? model.points.get(id))
      .filter((p): p is Point => !!p);
    const base: Point = pts.length
      ? {
          x: pts.reduce((sum, p) => sum + p.x, 0) / pts.length + 250,
          y: pts.reduce((sum, p) => sum + p.y, 0) / pts.length,
        }
      : {
          x: (sizeRef.current.w / 2 - camRef.current.x) / camRef.current.k,
          y: (sizeRef.current.h / 2 - camRef.current.y) / camRef.current.k,
        };
    // Avoid dropping directly on top of an existing node.
    const existing = [...model.points.values()];
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = (attempt * Math.PI) / 4;
      const radius = attempt === 0 ? 0 : 90 + Math.floor((attempt - 1) / 8) * 110;
      const candidate = {
        x: Math.round(base.x + Math.cos(angle) * radius),
        y: Math.round(base.y + Math.sin(angle) * radius),
      };
      const overlaps = existing.some(
        (p) => Math.abs(p.x - candidate.x) < 220 && Math.abs(p.y - candidate.y) < 76,
      );
      if (!overlaps) return candidate;
    }
    return base;
  }

  async function handleCreateNodeFromQuestion(input: {
    name: string;
    meaning: NodeMeaning;
    groupId: string;
    questionId?: string;
    linkedNodeIds: string[];
    reuse?: LibraryNode;
  }): Promise<{ ok: boolean; nodeId?: string; errors?: string[] }> {
    const trimmed = input.name.trim();
    if (!trimmed) return { ok: false, errors: ["Enter a node title."] };
    const duplicate = model.concepts.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      if (input.questionId) {
        const linked = attachNodeToQuestionInBundle(bundle, input.questionId, duplicate.id);
        const res = await onSaveBundle(linked);
        return { ...res, nodeId: duplicate.id };
      }
      return { ok: true, nodeId: duplicate.id };
    }

    const { bundle: added, id } = addNodeToBundle(
      pin(bundle, model),
      {
        name: trimmed,
        meaning: input.meaning,
        groupId: input.groupId,
        aliases: [],
        definition: "",
        sources: [],
        parentTags: [],
      },
      "concept",
    );
    const point = spawnPointNear(input.linkedNodeIds, input.groupId);
    let next: DatasetBundle = placeNewNode(added, model, id, input.groupId, point);
    if (input.questionId) {
      next = attachNodeToQuestionInBundle(next, input.questionId, id);
    }
    const res = input.reuse ? await reuseNode(next, id, input.reuse) : await onSaveBundle(next, noMoves);
    return res.ok ? { ok: true, nodeId: id } : res;
  }

  async function handleCreateRelationshipFromQuestion(input: {
    from: string;
    to: string;
    direction: RelDirection;
    label: string;
    explanation: string;
    questionId?: string;
  }): Promise<{ ok: boolean; relationshipId?: string; errors?: string[] }> {
    const id = createRelationshipId(bundle, input.from, input.label, input.to);
    const rel: Relationship = {
      id,
      from: input.from,
      to: input.to,
      direction: input.direction,
      label: input.label.trim(),
      explanation: input.explanation.trim(),
      sources: [],
      attachments: [],
    };
    let next = addRelationshipToBundle(bundle, rel);
    if (input.questionId) {
      next = attachRelationshipToQuestionInBundle(next, input.questionId, rel);
    }
    const res = await onSaveBundle(next);
    return res.ok ? { ok: true, relationshipId: id } : res;
  }

  async function changeKind(next: DatasetBundle, id: string, remove = false, keepEditing = false) {
    const group = model.entityById.get(id)!.kind === "group";
    const liftChildren = group && hasChildren(model, id);
    if (remove || liftChildren) {
      const ok = await confirm({
        title: remove ? "Delete this group and its links?" : "Convert this group to a single item?",
        message: "Its children will move up one level.",
        confirmLabel: remove ? "Delete" : "Convert",
        danger: remove,
      });
      if (!ok) return { ok: false, errors: [] };
    }
    const converted = convertNode(next, model, id, remove);
    const result = await onSaveBundle(converted, noMoves);
    if (result.ok) {
      cleanupRemovedAttachments(bundle, converted);
      selectEdited(remove ? "" : id, !group);
      if (!remove && keepEditing) {
        setEditorMode(group ? { kind: "edit-concept", conceptId: id } : { kind: "edit-group", groupId: id });
      }
    }
    return result;
  }

  const library = useCategories(
    model,
    userState.tagEdits,
    (nextTagEdits) =>
      onUpdateUserState((prev) => ({ ...prev, tagEdits: nextTagEdits })),
    saved,
    storageMode,
  );
  const { tree } = library;
  const { tags } = tree;
  const tagged = useMemo(() => panelTag
    ? model.concepts.filter((c) => model.matchesTag(tree, c.id, panelTag))
    : [], [model, tree, panelTag]);

  function snapshot(scroll = inspector.current?.scrollTop ?? 0) {
    return {
      chosen,
      tag,
      cam: glideTarget.current ?? camRef.current,
      query, connectionFilter, onlySelected, pathMode, pathFrom, pathTo, pathDirectedOnly,
      focus,
      armed,
      group,
      previous: previousView.current && { ...previousView.current },
      scroll,
    };
  }

  const last = history.back.at(-1);
  const navigationDisabled = busy || !!editorMode || !!gesture.preview;

  function navigate(direction: "back" | "forward") {
    if (navigationDisabled || gesture.drag.current) return;
    const prior = history.travel(direction, snapshot());
    if (!prior) return;
    refreshHistory(n => n + 1);
    clearPair();
    restoreScroll.current = prior.scroll;
    setTag(prior.tag);
    choose(prior.chosen);
    glide(prior.cam, prior.focus !== focus);
    isolate(prior.focus);
    arm(prior.armed);
    setGroup(prior.group);
    peek("");
    search(prior.query);
    setConnectionFilter(prior.connectionFilter);
    restrict(prior.onlySelected);
    setPathMode(prior.pathMode);
    setPathFrom(prior.pathFrom);
    setPathTo(prior.pathTo);
    setPathDirectedOnly(prior.pathDirectedOnly);
    previousView.current = prior.previous;
  }

  // The key of what the panel currently shows; content remounts (and fades in) when it changes.
  const panelKey = second ? JSON.stringify([chosen, second]) : editorMode
    ? `edit:${editorMode.kind}:${"conceptId" in editorMode ? editorMode.conceptId : "groupId" in editorMode ? editorMode.groupId : ""}`
    : pathMode
      ? `path:${pathFrom}:${pathTo}`
      : tag || chosen;
  // New panel content starts at the top, or where Back left off.
  useLayoutEffect(() => {
    if (inspector.current) inspector.current.scrollTop = 0;
  }, [panelKey]);
  useLayoutEffect(() => {
    if (restoreScroll.current === null) return;
    if (inspector.current) inspector.current.scrollTop = restoreScroll.current;
    restoreScroll.current = null;
  });

  // Numbers the Folio sections (01, 02, ...) in the order they render.
  let folio = 0;
  function section(
    id: string,
    title: string,
    content: ReactNode,
    count?: number,
    action?: ReactNode,
    /** Controls for the content itself, shown only while the section is open. */
    tools?: ReactNode,
  ) {
    const number = String(++folio).padStart(2, "0");
    return (
      <Disclosure
        key={id}
        open={!!expanded[id]}
        onOpenChange={(open) => onChangeExpanded((old) => ({ ...old, [id]: open }))}
        className="group/fold border-t border-line"
        headerClassName={cn(
          "gap-[11px] py-3 font-serif text-[15px] leading-[1.4] text-ink hover:bg-transparent hover:text-accent",
          "group-data-open/fold:text-accent [&>:last-child]:text-accent",
        )}
        title={
          <span className="flex items-baseline gap-[11px]">
            <span className="font-mono text-xs text-accent">{number}</span>
            <span className="min-w-0">{title}</span>
            {count !== undefined && <small className="font-mono text-[13px] text-accent">{count}</small>}
          </span>
        }
        tools={tools}
        actions={action}
        contentClassName="pb-[18px]"
      >
        {content}
      </Disclosure>
    );
  }

  function addAction(label: string, onClick: () => void) {
    return (
      <IconButton
        icon={PlusIcon}
        label={label}
        size="sm"
        iconSize={14}
        className="size-6 rounded-md border-line bg-transparent text-accent enabled:hover:border-accent enabled:hover:bg-accent enabled:hover:text-surface"
        onClick={onClick}
      />
    );
  }

  function explain(index: number) {
    // Relationship labels belong to the displayed neighborhood's inspector.
    const switching = !!focus && focus !== chosen;
    const target = switching ? focus : tag || chosen;
    flushSync(() => {
      setPanelOpen(true);
      clearPair();
      if (switching) {
        setEditorMode(null);
        choose(focus);
      }
      onChangeExpanded((old) => (old.connections ? old : { ...old, connections: true }));
      setOpenRelations((old) => {
        const ids = new Set(old.panel === target ? old.ids : []);
        ids.add(index);
        return { panel: target, ids };
      });
    });
    const reveal = () => {
      const panel = inspector.current;
      const row = document.getElementById(connectionAnchor(index));
      if (!panel || !row) return;
      panel.scrollTo({
        top: panel.scrollTop + row.getBoundingClientRect().top - panel.getBoundingClientRect().top - 14,
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
    };
    reveal();
    // The section and the explanation are still growing open, so the panel may not scroll far enough yet.
    window.clearTimeout(revealTimer.current);
    revealTimer.current = window.setTimeout(reveal, 280);
  }

  const selectedGroup = selectedGroupId
    ? model.entityById.get(selectedGroupId)
    : undefined;
  const selected = model.conceptById.get(chosen);
  const links = selectedGroupId
    ? model.related(selectedGroupId)
    : chosen
      ? model.related(chosen)
      : [];
  const coords = useMemo(() => focus ? neighborhood(mapModel, focus) : display.points,
    [focus, mapModel, display.points]);

  const filterKey = `kg:${model.subject.slug}:selected-links`;
  const [onlySelected, restrict] = useState(() => {
    try {
      return localStorage.getItem(filterKey) === "true";
    } catch {
      return false;
    }
  });

  useLayoutEffect(() => {
    const replaced = historyBundle.current !== bundle;
    if (replaced) {
      history.reset();
      historyBundle.current = bundle;
      previousView.current = null;
    }
    // Keep camera and search changes without adding a stop per frame or keystroke.
    const key = JSON.stringify([chosen, tag, focus, group, connectionFilter, onlySelected,
      pathMode && [pathFrom, pathTo, pathDirectedOnly]]);
    // The panel's scroll handler keeps the current stop up to date. Reading it here would make
    // the browser lay the page out again on every camera frame.
    if ((!editorMode && history.visit(snapshot(history.current?.scroll), key)) || replaced) refreshHistory(n => n + 1);
  });

  useEffect(() => {
    try {
      localStorage.setItem(filterKey, String(onlySelected));
    } catch {
      // Storage may be unavailable.
    }
  }, [filterKey, onlySelected]);

  const visible = useMemo(() => focus
    ? mapModel.related(focus)
    : pathMode
      ? onlySelected
        ? pathResult.kind === "found"
          ? pathResult.steps.map((s) => s.edge)
          : []
        : mapModel.relationships
      : onlySelected
        ? tag && !selectedGroupId
          ? []
          : mapModel.related(selectedGroupId || chosen)
        : mapModel.relationships,
    [focus, mapModel, pathMode, onlySelected, pathResult, tag, selectedGroupId, chosen]);
  // From the moment the selection box starts, before it covers anything.
  const selecting = multi.length > 0 || !!gesture.box;
  const active = pathMode
    ? ""
    : selectedGroupId
      ? selectedGroupId
      : tag || selecting
        ? ""
        : (!armed && !focus && !onlySelected && !arrows.on && hover) || chosen;
  const activeEntity = model.entityById.get(active || selectedGroupId || chosen);
  const accent = pathMode
    ? "var(--mint)"
    : (activeEntity?.color ?? model.groups[0]?.color ?? "#65eac1");
  const activeLinks = useMemo(() => active ? mapModel.related(active) : [], [active, mapModel]);
  const hideEdges = isUnconnectedPair(active, second, activeLinks);
  const neighbors = useMemo(() => new Set(
    (hideEdges ? [] : activeLinks).flatMap((e) => [e.from, e.to]),
  ), [hideEdges, activeLinks]);

  const subset = (g: number) => g < 0 ? allPoints :
    model.concepts
      .filter((c) => g < 0 || c.groupIndex === g)
      .map((c) => layout.points.get(c.id)!);

  const frame = (ps: Point[], pad = 0, instant = false) =>
    glide(fit(ps, allPoints, sizeRef.current.w, sizeRef.current.h, pad), instant);

  function resetOverview(g = -1) {
    clearPair();
    arm("");
    previousView.current = null;
    setTag("");
    peek("");
    if (g >= 0) {
      const anchor = model.groups[g]?.anchorConceptId;
      if (anchor) choose(anchor);
    }
    isolate("");
    setGroup(g);
    search("");
  }

  function overview(g = -1) {
    const wasFocused = !!focus;
    resetOverview(g);
    frame(subset(g), g < 0 ? 110 : 48, wasFocused);
  }

  function togglePack() {
    keptPackedBundle.current = null;
    const { w, h } = sizeRef.current;
    const aspect = packed ? 0 : w / h;
    setPackAspect(aspect);
    // Frame the whole map where it will settle, while the groups move there.
    if (focus) resetOverview();
    const target = aspect ? shiftModel(live, packOffsets(live, aspect)) : live;
    glide(fit(extent(target), [], w, h, 110), !!focus);
  }

  function clearSelection() {
    clearPair();
    arrows.select("");
    arm("");
    choose("");
    peek("");
    setTag("");
    setBoxed([]);
    setGroup(-1);
    search("");
  }

  /** Shows what the selection box covers as selected while it is still being drawn. */
  function previewBoxed(ids: string[]) {
    clearSelection();
    setBoxed(ids);
  }

  function selectBoxed(ids: string[]) {
    clearSelection();
    if (!ids.length) return;
    setEditorMode(null);
    if (ids.length > 1) setBoxed(ids);
    else if (model.conceptById.has(ids[0])) {
      choose(ids[0]);
      arm(ids[0]);
    } else setTag("@" + ids[0]);
  }

  function deselect() {
    clearSelection();
    if (autoFocus) {
      const wasFocused = !!focus;
      previousView.current = null;
      isolate("");
      frame(subset(-1), 110, wasFocused);
    }
  }

  function pick(id: string, shift = false) {
    if (!shift) showDetails();
    if (shift && !pathMode) {
      if (busy || (editorMode && !second)) return;
      const [first, next] = toggleConcept(selectedEntityId(chosen, tag, selectedGroupId), second, id);
      if (second && next === second) return;
      setTag("");
      search("");
      peek("");
      choose(first);
      arm(first);
      setEditorMode(next ? { kind: "add-rel", fromId: first, fixedTo: next } : null);
      return;
    }
    setEditorMode(null);
    if (pathMode) {
      if (!pathFrom) {
        setPathFrom(id);
      } else if (id !== pathFrom) {
        setPathTo(id);
      }
      return;
    }
    if (autoFocus && (focus || armed === id)) {
      open(id);
      return;
    }
    setTag("");
    search("");
    peek("");
    choose(id);
    arm(id);
  }

  function togglePathMode() {
    clearPair();
    if (pathMode) {
      setPathMode(false);
      return;
    }
    const startId = selectedGroupId || chosen || model.defaultConceptId;
    isolate("");
    setTag("");
    arm("");
    setGroup(-1);
    search("");
    setPathFrom(startId);
    setPathTo("");
    setPathMode(true);
  }

  function exploreNode(nodeId: string, focusConcept = true) {
    setPathMode(false);
    const entity = model.entityById.get(nodeId);
    if (entity?.kind === "group") {
      filterBy("@" + nodeId);
    } else {
      open(nodeId, focusConcept);
    }
  }

  // Wait for the first fit so it cannot overwrite a jump from the notebook.
  const priorSize = useRef<typeof size | undefined>(undefined);
  const pendingSelection = useRef(initialSelection);
  useEffect(() => {
    const target = pendingSelection.current;
    if (!target || !priorSize.current) return;
    pendingSelection.current = null;
    const entity = model.entityById.get(target.id);
    if (entity?.kind === "group") filterBy("@" + entity.id, true);
    else if (entity) open(entity.id, false);
  }, [size, model]);

  function leaveFocus() {
    clearPair();
    const view = previousView.current;
    if (selectedGroupId) {
      filterBy("@" + selectedGroupId, true);
    } else if (view?.id === chosen) {
      isolate("");
      glide(view.cam, true);
      arm(chosen);
      peek("");
      previousView.current = null;
    } else if (chosen) {
      open(chosen, false);
    }
  }

  function open(id: string, local = true) {
    showDetails();
    clearPair();
    if (local && !focus) previousView.current = { cam: camRef.current, id: chosen };
    // Entering, leaving or re-centering the focused view swaps the layout.
    const layoutChanges = local ? focus !== id : !!focus;
    arm(local ? "" : id);
    setTag("");
    peek("");
    choose(id);
    isolate(local ? id : "");
    setGroup(-1);
    search("");
    if (local) frame([...neighborhood(mapModel, id).values()], 0, layoutChanges);
    else {
      const p = layout.points.get(id);
      if (p) {
        const { w, h } = sizeRef.current;
        glide({ x: w / 2 - p.x * 1.1, y: h / 2 - p.y * 1.1, k: 1.1 }, layoutChanges);
      }
    }
  }

  function followCaret(caret: DOMRect) {
    if (!surface) return;
    const view = surface.getBoundingClientRect();
    // Leave room for the toolbars along the top and bottom edges.
    const { x, y } = panToReveal(caret, {
      left: view.left + 24, right: view.right - 24, top: view.top + 72, bottom: view.bottom - 72,
    });
    const cam = camRef.current;
    if (x || y) glide({ ...cam, x: cam.x + x, y: cam.y + y });
  }

  function zoomed(c: Camera, f: number, px: number, py: number): Camera {
    const point = { x: px, y: py };
    return zoomAt(c, f, point, point, fitScale);
  }

  function zoom(f: number, px = sizeRef.current.w / 2, py = sizeRef.current.h / 2) {
    stopGlide();
    trackInput(zoomed(camRef.current, f, px, py));
  }

  // Wheel notches add up to one target zoom, which the map then eases toward.
  function zoomSmoothly(f: number, x: number, y: number) {
    if (prefersReducedMotion()) return zoom(f, x, y);
    const running = wheelZoom.current;
    if (!running) stopGlide();
    const k = zoomed({ ...camRef.current, k: running?.k ?? camRef.current.k }, f, x, y).k;
    const state = { k, speed: running?.speed ?? 0, x, y };
    wheelZoom.current = state;
    glideTarget.current = zoomed(camRef.current, k / camRef.current.k, x, y);
    if (running) return;
    let last = performance.now();
    const tick = (now: number) => {
      const state = wheelZoom.current;
      if (!state) return;
      const cam = camRef.current;
      const next = easeZoom(cam.k, state.k, state.speed, Math.min(0.05, Math.max(0, now - last) / 1000));
      last = Math.max(last, now);
      state.speed = next.speed;
      if (next.done) stopGlide();
      else glideFrame.current = requestAnimationFrame(tick);
      trackInput(zoomed(cam, next.k / cam.k, state.x, state.y));
    };
    glideFrame.current = requestAnimationFrame(tick);
  }

  // Zoom buttons glide, building on a glide that is still running.
  function zoomStep(f: number) {
    const { w, h } = sizeRef.current;
    glide(zoomed(glideTarget.current ?? camRef.current, f, w / 2, h / 2));
  }

  const view = useRef({ focus, autoFocus, group, tag, tree });
  view.current = { focus, autoFocus, group, tag, tree };

  useEffect(() => {
    const el = surface;
    if (!el) return;

    const observer = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w < 80 || h < 80) return;
      resize({ w, h });
      sizeRef.current = { w, h };
      const { focus, autoFocus, group, tag, tree } = view.current;
      const old = priorSize.current;
      priorSize.current = { w, h };
      if (old && !autoFocus) return;
      const ps =
        focus
          ? [...neighborhood(mapModel, focus).values()]
          : tag
            ? model.concepts
                .filter((c) => model.matchesTag(tree, c.id, tag))
                .map((c) => layout.points.get(c.id)!)
            : subset(group);
      const pad = focus ? 0 : tag ? 120 : group < 0 ? 110 : 48;
      const next = fit(ps, allPoints, w, h, pad);
      if (!old) move(next);
      else {
        const before = fit(ps, allPoints, old.w, old.h, pad);
        const factor = next.k / before.k;
        const adjust = (c: typeof cam) => ({
          x: w / 2 + (c.x - old.w / 2) * factor,
          y: h / 2 + (c.y - old.h / 2) * factor,
          k: c.k * factor,
        });
        // A resize during a glide lands on the (adjusted) destination at once.
        const goal = glideTarget.current;
        stopGlide();
        if (goal) move(adjust(goal));
        else move(adjust);
        if (previousView.current)
          previousView.current.cam = adjust(previousView.current.cam);
        for (const entry of [...history.back, ...history.forward]) {
          entry.cam = adjust(entry.cam);
          if (entry.previous) {
            entry.previous = {
              ...entry.previous,
              cam: adjust(entry.previous.cam),
            };
          }
        }
      }
    });
    observer.observe(el);
    const scrollKind = createScrollDetector();
    const wheel = (e: WheelEvent) => {
      if (e.target instanceof Element) {
        if (e.target.closest("input, select, button")) return;
      }
      e.preventDefault();
      if (gesture.drag.current || arrows.isDrawing()) return;
      const unit = e.deltaMode ? 25 : 1;
      if (!e.ctrlKey && !e.metaKey && scrollKind(e) === "trackpad") {
        stopGlide();
        const cam = camRef.current;
        trackInput({ ...cam, x: cam.x - e.deltaX * unit, y: cam.y - e.deltaY * unit });
        return;
      }
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const delta = e.deltaY * unit;
      // Browsers report a trackpad pinch as Ctrl + scroll in small steps, and a wheel notch as one big step.
      // A pinch is already smooth, so the map follows the fingers directly.
      if ((e.ctrlKey || e.metaKey) && Math.abs(delta) < 50) zoom(Math.exp(-Math.max(-16, Math.min(16, delta)) * 0.01), x, y);
      else zoomSmoothly(Math.exp(-delta * 0.0016), x, y);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", wheel);
    };
  }, [surface, mapModel, fitScale]);

  const searchLimit = 200;
  const searchInput = useRef<HTMLInputElement>(null);
  const lowerQuery = query.trim().toLowerCase();
  const searchIndex = useMemo(() => [...model.entityById.values()].map(c => ({
    concept: c,
    name: c.name.toLowerCase(),
    text: [c.name, c.aliases.join(" "), c.groupName, markdownToPlainText(c.definition ?? ""),
      (tags[c.id] ?? []).map(t => formatTag(t, model)).join(" ")].join(" ").toLowerCase(),
  })), [model, tags]);
  const matches = useMemo(() => {
    // Exact names come first, then partial names and finally matches in supporting text.
    const exact = [], names = [], others = [];
    if (!lowerQuery) return [];
    for (const { concept, name, text } of searchIndex) {
      if (!text.includes(lowerQuery)) continue;
      if (name === lowerQuery) exact.push(concept);
      else if (name.includes(lowerQuery)) {
        if (names.length < searchLimit) names.push(concept);
      } else if (others.length < searchLimit) others.push(concept);
    }
    return exact.concat(names, others).slice(0, searchLimit);
  }, [lowerQuery, searchIndex]);

  const journey = useJourney(
    model,
    tag ? "" : chosen,
    (id) => {
      setPathMode(false);
      open(id);
      if (inspector.current) inspector.current.scrollTop = 0;
    },
    userState.journey,
    (patch) =>
      onUpdateUserState((prev) => ({
        ...prev,
        journey: { ...prev.journey, ...patch },
      })),
    saved,
  );

  function filterBy(t: string, zoom = autoFocus) {
    showDetails();
    const wasFocused = !!focus;
    resetOverview();
    setTag(t);
    if (!zoom) return;
    if (t.startsWith("@")) {
      const box = layout.boundsById.get(t.slice(1));
      if (box) {
        frame([
          { x: box.center.x - box.halfW, y: box.center.y - box.halfH },
          { x: box.center.x + box.halfW, y: box.center.y + box.halfH },
        ], 0, wasFocused);
        return;
      }
    }
    frame(
      model.concepts
        .filter((c) => model.matchesTag(tree, c.id, t))
        .map((c) => layout.points.get(c.id)!),
      120,
      wasFocused,
    );
  }

  function collapsePanelButton() {
    return (
      <IconButton
        icon={PanelRightCloseIcon}
        label="Hide details panel"
        tooltip={`Hide details panel (${DETAILS_PANEL_SHORTCUT_KEY})`}
        aria-keyshortcuts={DETAILS_PANEL_SHORTCUT_KEY}
        variant="ghost"
        size="sm"
        className="text-accent"
        onClick={() => setPanelOpen(false)}
      />
    );
  }

  function panelTop(label: string, groupId?: string, actions?: ReactNode) {
    const destination =
      last &&
      (last.tag
        ? formatTag(last.tag, model)
        : model.conceptById.get(last.chosen)?.name ?? last.chosen);
    return (
      <div className="flex min-h-[25px] items-center justify-between gap-2.5 border-y border-accent py-[9px]">
        {destination && (
          <IconButton
            icon={ArrowLeftIcon}
            label={"Back to " + destination}
            variant="ghost"
            size="sm"
            tooltipSide="bottom-start"
            className="-my-1.5 -ml-1.5 text-accent"
            disabled={navigationDisabled}
            onClick={() => navigate("back")}
          />
        )}
        <small className={cn(eyebrow, "min-w-0 flex-1")}>
          {tag || !groupId ? (
            label
          ) : (
            <Tooltip content={"Browse " + selected?.groupPathNames.join(" → ")} side="bottom-end">
              <button
                type="button"
                className="inline-flex cursor-pointer items-center gap-0.5 uppercase hover:bg-transparent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                onClick={() => filterBy("@" + groupId)}
              >
                {label}
                <ChevronRightIcon size={12} aria-hidden="true" />
              </button>
            </Tooltip>
          )}
        </small>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          {collapsePanelButton()}
        </div>
      </div>
    );
  }

  function tagButtons(ids: string[]) {
    return ids.map((t) => (
      <button
        key={t}
        type="button"
        aria-pressed={tag === t}
        onClick={() => filterBy(t)}
        className={cn(
          "max-w-full cursor-pointer rounded-full bg-accent/12 px-[9px] py-1 text-left font-sans text-[11.5px] leading-[1.25] font-semibold wrap-anywhere text-accent transition",
          "hover:bg-accent hover:text-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          "aria-pressed:bg-accent aria-pressed:text-on-accent",
        )}
      >
        {formatTag(t, model)}
      </button>
    ));
  }

  function nodeActions(isGroup: boolean) {
    const kind = isGroup ? "group" : "node";
    return (
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          icon={CopyIcon}
          label={"Copy " + kind}
          aria-keyshortcuts="Control+C Meta+C"
          variant="ghost"
          size="sm"
          disabled={!canCopy}
          onClick={copySelection}
        />
        {canEdit && editButton("Edit " + kind, () => setEditorMode(isGroup
          ? { kind: "edit-group", groupId: copyId }
          : { kind: "edit-concept", conceptId: copyId }))}
      </div>
    );
  }

  function editButton(label: string, onClick: () => void) {
    return (
      <IconButton
        data-tour-edit
        icon={SquarePenIcon}
        label={label}
        variant="ghost"
        size="sm"
        className="text-accent"
        onClick={onClick}
      />
    );
  }

  function connectionsSection(ownerId: string) {
    return section(
      "connections",
      "Connections",
      <ConnectionViews
        key={ownerId}
        view={connectionView}
        ownerId={ownerId}
        model={model}
        links={links}
        open={openRelations.panel === panelKey ? openRelations.ids : noneOpen}
        onOpenChange={(index, open) =>
          setOpenRelations((old) => {
            const ids = new Set(old.panel === panelKey ? old.ids : []);
            if (open) ids.add(index);
            else ids.delete(index);
            return { panel: panelKey, ids };
          })
        }
        onExplore={exploreNode}
        onEdit={canEdit ? (rel) => setEditorMode({ kind: "edit-rel", rel }) : undefined}
        onOpenAttachment={(attachments, index) => setLightbox({ attachments, index })}
      />,
      links.length,
      canEdit
        ? addAction("Add connection", () => setEditorMode({ kind: "add-rel", fromId: ownerId }))
        : undefined,
      links.length > 0 && <ConnectionViewSwitch view={connectionView} onChange={onChangeConnectionView} />,
    );
  }

  function attachmentsSection(attachments: Attachment[]) {
    if (attachments.length === 0) return null;
    return section(
      "attachments",
      "Attachments",
      <AttachmentsGallery
        slug={model.subject.slug}
        attachments={attachments}
        onOpen={(index) => setLightbox({ attachments, index })}
      />,
      attachments.length,
    );
  }

  /** One section per visual. They share an open state, so it carries over between nodes (D11). */
  function visualSections(visuals: string[]) {
    return visuals.map((id) => (
      <Fragment key={id}>
        {section(
          "visual",
          "Visual · " + visualName(id),
          isVisualId(id) ? (
            <NodeVisual id={id} large={largeVisual === id} onCloseLarge={() => setLargeVisual("")} />
          ) : (
            <p className={cn(reading, "text-muted")}>This app doesn’t have this visual.</p>
          ),
          undefined,
          isVisualId(id) && (
            <IconButton
              icon={MaximizeIcon}
              label={"Open " + visualName(id) + " large"}
              variant="ghost"
              size="sm"
              className="text-accent"
              onClick={() => {
                // The large view belongs to the section, which has to be open to show it.
                onChangeExpanded((old) => (old.visual ? old : { ...old, visual: true }));
                setLargeVisual(id);
              }}
            />
          ),
        )}
      </Fragment>
    ));
  }

  function linksSection(sources: Source[]) {
    if (sources.length === 0) return null;
    return section("source", "Links", <LinksList links={sources} />, sources.length);
  }

  function renderQaNotesSection(
    entityId: string,
    entityName: string,
    qaList: StudyQuestion[],
    notesList: NoteItem[],
  ) {
    const linkedQuestions = model.questionsForEntity(entityId);
    const total = linkedQuestions.length + qaList.length + notesList.length;
    if (total === 0 && !canEdit) return null;
    return section(
      "question",
      "Q&A + Notes",
      <>
        {total === 0 && <p className={cn(reading, "text-muted")}>No Q&amp;As or notes yet.</p>}
        {linkedQuestions.map((q) => {
          const answered = isQuestionAnswered(q);
          return (
            <Disclosure
              key={`q:${q.id}`}
              chevronStart
              className="group/qa border-t border-line first:border-t-0"
              headerClassName={cn(
                "items-baseline py-2.5 font-serif text-[15px] leading-normal text-ink hover:bg-transparent @[540px]:text-lg",
                "group-data-open/qa:text-accent [&>:first-child]:self-center",
              )}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  <span>{q.prompt}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide uppercase",
                      answered
                        ? "bg-accent/12 text-accent"
                        : "bg-warning/15 text-warning",
                    )}
                  >
                    {answered ? "Answered" : "Open"}
                  </span>
                </span>
              }
              contentClassName="pb-4"
            >
              {answered ? (
                <p className={cn(reading, "whitespace-pre-wrap")}>{q.answer}</p>
              ) : (
                <p className={cn(reading, "text-muted")}>Unanswered.</p>
              )}
              <div className="mt-2 flex items-center justify-between gap-2">
                <small className="font-sans text-xs text-muted">{formatTimestamp(q.createdAt)}</small>
                <IconButton
                  icon={ArrowRightIcon}
                  label="Open in Questions"
                  variant="ghost"
                  size="sm"
                  className="text-accent"
                  onClick={() => {
                    setSelectedQuestionId(q.id);
                    onChangeQuestionsOpen(true);
                  }}
                />
              </div>
            </Disclosure>
          );
        })}
        {qaList.map((item, idx) => (
          <Disclosure
            key={`qa:${idx}`}
            chevronStart
            className="group/qa border-t border-line first:border-t-0"
            headerClassName={cn(
              "items-baseline py-2.5 font-serif text-[15px] leading-normal text-ink hover:bg-transparent @[540px]:text-lg",
              "group-data-open/qa:text-accent [&>:first-child]:self-center",
            )}
            title={item.prompt}
            contentClassName="pb-4"
          >
            <p className={reading}>{item.answer}</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              {item.createdAt && <small className="font-sans text-xs text-muted">{formatTimestamp(item.createdAt)}</small>}
              {canEdit && (
                <IconButton
                  icon={TrashIcon}
                  label="Remove Q&A"
                  variant="ghost"
                  size="sm"
                  className="ml-auto enabled:hover:bg-danger-soft/10 enabled:hover:text-danger-soft"
                  onClick={() => onSaveBundle(removeQaOrNoteFromBundle(bundle, entityId, "qa", idx))}
                />
              )}
            </div>
          </Disclosure>
        ))}
        {notesList.map((note, idx) => (
          <div key={`note:${idx}`} className="border-t border-line py-3 first:border-t-0">
            <p className={reading}>{note.text}</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <small className="font-sans text-xs text-muted">
                Note{note.createdAt ? ` · ${formatTimestamp(note.createdAt)}` : ""}
              </small>
              {canEdit && (
                <IconButton
                  icon={TrashIcon}
                  label="Remove note"
                  variant="ghost"
                  size="sm"
                  className="enabled:hover:bg-danger-soft/10 enabled:hover:text-danger-soft"
                  onClick={() => onSaveBundle(removeQaOrNoteFromBundle(bundle, entityId, "note", idx))}
                />
              )}
            </div>
          </div>
        ))}
      </>,
      total,
      canEdit
        ? addAction("Add Q&A or note", () => setEditorMode({ kind: "add-qa-note", entityId, entityName }))
        : undefined,
    );
  }

  function headingName(id: string, label?: string) {
    const node = model.entityById.get(id);
    if (!node) return label ?? id;
    return <><MeaningIcon meaning={node.meaning} />&nbsp;{label ?? node.name}</>;
  }

  function termPanel() {
    if (!selected) return null;
    return (
      <>
        {panelTop(selected.groupName, selected.groupId, nodeActions(false))}
        <h2 data-tour-node-heading className={heading}>{headingName(selected.id)}</h2>
        {selected.definition.trim() ? (
          <Markdown source={selected.definition} dropCap className={reading} />
        ) : (
          <p className={cn(reading, "flex items-center gap-2 p-0 text-muted")}>
            <span className="inline-block size-2 rounded-full bg-warning" aria-hidden="true" />
            <span>No definition yet.</span>
          </p>
        )}
        <div
          className="tagGrid mt-[13px] mb-[18px] flex flex-wrap gap-x-[5px] gap-y-1"
          role="group"
          aria-label="Tags"
        >
          {tagButtons(tags[selected.id] ?? [])}
          <EditTags
            key={selected.id}
            conceptId={selected.id}
            model={model}
            library={library}
          />
        </div>
        {visualSections(selected.visuals)}
        {connectionsSection(selected.id)}
        {renderQaNotesSection(
          selected.id,
          selected.name,
          selected.qa,
          selected.notes,
        )}
        {attachmentsSection(selected.attachments)}
        {linksSection(selected.sources)}
        {journey.aside && section("check", "Chapter check", journey.aside)}
      </>
    );
  }

  function pathStepHead(index: number, children: ReactNode) {
    return (
      <div className="mb-1.5 flex items-baseline gap-2.5">
        <span className="flex-none font-mono text-xs leading-none text-accent">
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1 font-serif text-[15px] leading-[1.45] text-ink">{children}</div>
      </div>
    );
  }

  function openStep(id: string, name: string) {
    return (
      <IconButton
        icon={ArrowRightIcon}
        label={"Open " + name}
        variant="ghost"
        size="sm"
        className="text-accent"
        onClick={() => {
          setPathMode(false);
          exploreNode(id, false);
        }}
      />
    );
  }

  function pathPanel() {
    const name = (id: string) => model.entityById.get(id)?.name ?? id;
    const note = "my-3 mb-4 max-w-none border-l-2 border-accent pl-2.5 font-sans text-[13.5px] leading-[1.45] text-muted";
    return (
      <div>
        <div className="flex min-h-[25px] items-center justify-between gap-2.5 border-y border-accent py-[9px]">
          <small className={eyebrow}>
            Path explorer
            {pathResult.kind === "found" &&
              ` · ${pathResult.steps.length} ${pathResult.steps.length === 1 ? "step" : "steps"}`}
            {pathResult.kind === "contained" &&
              ` · ${pathResult.hierarchyIds.length - 1} ${pathResult.hierarchyIds.length - 1 === 1 ? "layer" : "layers"}`}
          </small>
          {collapsePanelButton()}
        </div>
        {pathResult.kind === "idle" ? (
          <>
            <h2 className={heading}>Trace a connection</h2>
            <RouteIcon size={56} aria-hidden="true" className="mt-6 text-accent opacity-40" />
          </>
        ) : pathResult.kind === "same" ? (
          <>
            <h2 className={heading}>{headingName(pathResult.nodeId)}</h2>
            <p className={reading}>Start and destination are the same node.</p>
          </>
        ) : pathResult.kind === "contained" ? (
          <>
            <h2 data-tour-node-heading={!!selectedGroup || undefined} className={cn(heading, categoryHeading)}>
              {headingName(pathResult.fromId)} → {headingName(pathResult.toId)}
            </h2>
            <p className={reading}>
              {pathResult.relation === "ancestor" ? (
                <>
                  <b>{name(pathResult.toId)}</b> lives inside <b>{name(pathResult.fromId)}</b>.
                </>
              ) : (
                <>
                  <b>{name(pathResult.fromId)}</b> belongs to <b>{name(pathResult.toId)}</b>.
                </>
              )}
            </p>
            <ol className="m-0 mt-4 flex list-none flex-col gap-3.5 p-0">
              {pathResult.hierarchyIds.slice(0, -1).map((id, idx) => {
                const nextId = pathResult.hierarchyIds[idx + 1]!;
                const verb = pathResult.relation === "ancestor" ? "contains" : "belongs to";
                return (
                  <li key={idx} className="flex items-start gap-2 border-t border-line pt-3.5">
                    <div className="min-w-0 flex-1">
                      {pathStepHead(
                        idx,
                        <>
                          <b>{name(id)}</b> <span className="text-accent">→ {verb} →</span> <b>{name(nextId)}</b>
                        </>,
                      )}
                    </div>
                    {openStep(nextId, name(nextId))}
                  </li>
                );
              })}
            </ol>
          </>
        ) : pathResult.kind === "disconnected" ? (
          <>
            <h2 className={cn(heading, categoryHeading)}>No connecting path</h2>
            <p className={reading}>
              There is currently no {pathDirectedOnly ? "forward-only " : ""}chain of relationships linking{" "}
              <b>{name(pathResult.fromId)}</b> and <b>{name(pathResult.toId)}</b>.
            </p>
            <div className="mt-[18px]">
              {[pathResult.fromId, pathResult.toId].map((id) => (
                <NavRow
                  key={id}
                  onClick={() => {
                    setPathMode(false);
                    exploreNode(id, false);
                  }}
                >
                  {name(id)}
                </NavRow>
              ))}
            </div>
          </>
        ) : (
          <>
            <h2 className={cn(heading, categoryHeading)}>
              {headingName(pathFrom)} → {headingName(pathTo)}
            </h2>
            {(pathResult.startId !== pathResult.fromId || pathResult.endId !== pathResult.toId) && (
              <p className={note}>
                Closest bridge: <b>{name(pathResult.startId)}</b>
                {pathResult.startId !== pathResult.fromId && ` (in ${name(pathResult.fromId)})`} →{" "}
                <b>{name(pathResult.endId)}</b>
                {pathResult.endId !== pathResult.toId && ` (in ${name(pathResult.toId)})`}
              </p>
            )}
            {!pathResult.directed && (
              <p className={note}>
                Connected through shared nodes — some arrows point opposite to the reading order.
              </p>
            )}
            <ol className="m-0 mt-4 flex list-none flex-col gap-3.5 p-0">
              {pathResult.steps.map((s, idx) => (
                <li key={idx} className="border-t border-line pt-3.5">
                  {pathStepHead(
                    idx,
                    <>
                      <b>{name(s.edge.from)}</b>{" "}
                      <span className="text-accent">
                        {symbols[s.edge.direction]} {s.edge.label} {symbols[s.edge.direction]}
                      </span>{" "}
                      <b>{name(s.edge.to)}</b>
                    </>,
                  )}
                  <div className="flex items-start gap-2">
                    <p className={cn(reading, "mt-1.5 mb-1 flex-1 leading-[1.6]")}>{s.edge.explanation}</p>
                    {openStep(s.toId, name(s.toId))}
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    );
  }

  function tagPanel(tag: string) {
    return (
      <>
        {panelTop((selectedGroup ? "Group" : "Matching nodes") + " · " + tagged.length, undefined, selectedGroup && nodeActions(true))}
        <h2 className={cn(heading, categoryHeading)}>
          {selectedGroup ? headingName(selectedGroup.id, formatTag(tag, model)) : formatTag(tag, model)}
        </h2>
        {selectedGroup?.definition?.trim() && (
          <Markdown source={selectedGroup.definition} className={reading} />
        )}
        {selectedGroup && (tags[selectedGroup.id] ?? []).length > 0 && (
          <div className="tagGrid mt-[13px] mb-[18px] flex flex-wrap gap-x-[5px] gap-y-1" role="group" aria-label="Tags">
            {tagButtons(tags[selectedGroup.id] ?? [])}
          </div>
        )}
        <Branches tag={tag} model={model} tree={tree} visit={filterBy} pick={pick} />
        {selectedGroup && visualSections(selectedGroup.visuals)}
        {selectedGroup && (links.length > 0 || canEdit) && connectionsSection(selectedGroup.id)}
        {selectedGroup &&
          renderQaNotesSection(selectedGroup.id, selectedGroup.name, selectedGroup.qa, selectedGroup.notes)}
        {selectedGroup && attachmentsSection(selectedGroup.attachments)}
        {selectedGroup && linksSection(selectedGroup.sources)}
        {selectedGroup ? (
          section(
            "concepts",
            "Nodes",
            !tagged.length ? (
              <p className={cn(reading, "text-muted")}>No terms currently in this group.</p>
            ) : (
              <div className="[&>:first-child]:border-t-0">
                {tagged.map((c) => (
                  <NavRow key={c.id} onClick={() => pick(c.id)}>
                    {c.name}
                  </NavRow>
                ))}
              </div>
            ),
            tagged.length,
          )
        ) : (
          <div className="mt-[18px]">
            {!tagged.length && <p className={cn(reading, "text-muted")}>No terms currently carry this tag.</p>}
            {tagged.map((c, i) => (
              <motion.div
                key={c.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(i, 12) * 0.018, ease: [0.22, 1, 0.36, 1] }}
              >
                <NavRow onClick={() => pick(c.id)} hint={c.groupName}>
                  {c.name}
                </NavRow>
              </motion.div>
            ))}
          </div>
        )}
      </>
    );
  }

  /** One group in the map overview. It opens to its own groups, then the nodes that sit directly in it. */
  function overviewGroup(grp: Subgroup, nested = false): ReactNode {
    const inside = model.concepts.filter((c) => c.groupPathIds.includes(grp.id));
    const direct = inside.filter((c) => c.groupPathIds.at(-1) === grp.id);
    const color = model.entityById.get(grp.id)?.color;
    return (
      <Disclosure
        key={grp.id}
        className="border-t border-line first:border-t-0"
        headerClassName={cn("text-ink hover:text-accent", nested ? "py-1.5 text-[15px]" : "py-2")}
        contentClassName={cn("pb-2", nested ? "pl-[19px]" : "pl-[21px]")}
        open={openGroups.has(grp.id)}
        onOpenChange={(isOpen) =>
          setOpenGroups((old) => {
            const next = new Set(old);
            if (isOpen) next.add(grp.id);
            else next.delete(grp.id);
            return next;
          })
        }
        title={
          <span className="flex items-center gap-2.5">
            {/* Outer groups get a filled dot; groups inside them an outlined box, like on the map. */}
            <i
              aria-hidden="true"
              className={cn("flex-none", nested ? "size-[9px] rounded-[3px] border-[1.5px]" : "size-[11px] rounded-full")}
              style={nested ? { borderColor: color } : { background: color }}
            />
            <span className="min-w-0 flex-1">{grp.name}</span>
            <small className={meta}>{inside.length}</small>
          </span>
        }
      >
        {grp.subgroups?.map((sub) => overviewGroup(sub, true))}
        {direct.map((c) => (
          <NavRow key={c.id} onClick={() => pick(c.id)} className="py-1.5 text-[15px] first:border-t-0">
            {c.name}
          </NavRow>
        ))}
        {!grp.subgroups?.length && !direct.length && (
          <p className="m-0 py-1.5 text-[15px] text-muted">No nodes yet.</p>
        )}
      </Disclosure>
    );
  }

  function overviewPanel() {
    return (
      <>
        <div className="flex min-h-[25px] items-center justify-between gap-2.5 border-y border-accent py-[9px]">
          <small className={eyebrow}>Map overview</small>
          {collapsePanelButton()}
        </div>
        <div className="mt-[18px]">
          {model.subject.groups.map((grp) => overviewGroup(grp))}
        </div>
      </>
    );
  }

  const accentStyle = {
    "--group-color":
      tag.startsWith("@") && tagged.length
        ? tagged[0].color
        : (selectedGroup?.color ?? selected?.color ?? model.groups[0]?.color ?? "#65eac1"),
  } as React.CSSProperties;

  const dot = cam.k * 42;
  const hovered = hover ? model.conceptById.get(hover) : undefined;
  const hoveredPoint = hovered ? coords.get(hovered.id) : undefined;
  camera.tooltipPoint.current = hoveredPoint;
  const hasHighlight = pathMode || !!tag || selecting || questionHighlightOn || !!active;
  const activeContainers = useMemo(() => !focus && !preview && hasHighlight
    ? litContainers(
        display.subject.groups,
        [
          ...multiSet,
          ...(pathMode
            ? pathNodeSet
            : questionHighlightOn && !selecting
              ? [...questionNodeSet, ...(active ? [active] : [])]
              : [...neighbors, ...(active ? [active] : []), ...(second ? [second] : [])]),
          ...display.concepts.flatMap((c) => {
            const isOnPath = pathMode && pathNodeSet.has(c.id);
            const isQuestionNode = questionHighlightOn && questionNodeSet.has(c.id);
            const isNeighbor = neighbors.has(c.id);
            const current = pathMode
              ? isOnPath
              : tag
                ? display.matchesTag(tree, c.id, tag)
                : c.id === active || c.id === second || multiSet.has(c.id);
            const opacity = nodeOpacity({
              outside: outsideFilter(c.meaning, connectionFilter),
              pathMode,
              isOnPath,
              hasTag: !!tag || selecting,
              questionHighlight: questionHighlightOn,
              isQuestionNode,
              hasActive: !!active,
              current,
              isNeighbor,
            });
            return opacity === 1 ? c.groupPathIds : [];
          }),
        ],
        selectedGroupId,
      )
    : null, [focus, preview, hasHighlight, display, pathMode, pathNodeSet, questionHighlightOn,
      questionNodeSet, active, neighbors, second, tag, multiSet, selecting, tree, connectionFilter, selectedGroupId]);
  const contextAction = tag
    ? { key: "clear", icon: XIcon, label: tag.startsWith("@") ? "Clear group" : "Clear tag" }
    : focus
      ? { key: "locate", icon: LocateIcon, label: "Locate in map" }
      : null;

  const arrowBox = (id: string) => {
    const box = bounds(id);
    return box && { ...box, isGroup: model.entityById.get(id)?.kind === "group" };
  };
  // Arrows join what the map shows right now, so they follow drags, packing and layout changes.
  const arrowBoxes = useMemo(() => new Map(arrows.list.flatMap(({ from, to }) => [from, to]).flatMap((id) => {
    const at = focus ? coords.get(id) : undefined;
    const box = focus ? at && { center: at, halfW: 111, halfH: 34 } : arrowBox(id);
    return box ? [[id, box] as const] : [];
  })), [arrows.list, display, preview, focus, coords]);
  const litNodes = useMemo(() => !hasHighlight ? null : new Set(pathMode ? pathNodeSet : [
    active, second, ...multiSet,
    ...(selectedGroupId ? members(model, selectedGroupId) : []),
    ...(questionHighlightOn ? questionNodeSet : []),
    ...(tag && !selectedGroupId ? display.concepts.filter((c) => display.matchesTag(tree, c.id, tag)).map((c) => c.id) : []),
  ]), [hasHighlight, pathMode, pathNodeSet, active, second, multiSet, selectedGroupId, model, questionHighlightOn, questionNodeSet, tag, display, tree]);
  const nodeName = useStableCallback((id: string) => model.entityById.get(id)?.name ?? id);
  function outlineAround(id: string) {
    const box = focus ? undefined : display.containers.find((b) => b.id === id);
    if (box) {
      const { rx, style } = groupHeader(box);
      return outline(box.width + 12, box.height + 12, rx + 6, style.shape);
    }
    return outline(232, 78, 22, appearance[display.entityById.get(id)?.meaning ?? "concept"].shape);
  }

  /** Where a group's name sits, so its box, name editor and description all line up. */
  function groupHeader(box: (typeof display.containers)[number], zoom = cam.k) {
    const entity = display.entityById.get(box.id);
    const meaning = entity?.meaning ?? "concept";
    const style = appearance[meaning];
    const d = box.depth;
    const isTop = d === 0;
    const rx = style.shape === "pill" ? 34 : isTop
      ? Math.min(64, box.height * 0.12)
      : Math.max(8, 26 - d * 5);
    const topPad = isTop ? 62 : d === 1 ? 42 : 34;
    const canExpand = hasInlineDescription(entity);
    const sidePad = style.tag !== "none" ? 84 : style.icon !== "none" ? 38 : betweenZooms(zoom, [0.95, 0.65], 24, 12);
    // Keep the name clear of the button in the right corner; a centered name needs the same room on both sides.
    const buttonPad = canExpand ? betweenZooms(zoom, [SMALL_BUTTON_ZOOM, 0.5], 40, 0) : 0;
    const endPad = Math.max(sidePad, buttonPad);
    const labelWidth = box.width - endPad - (isTop ? endPad : sidePad);
    // Zoomed out, the name may use the whole header instead of its usual share.
    const maxByHeight = betweenZooms(zoom, [0.95, 0.65], isTop ? 36 : topPad * 0.54, isTop ? 52 : topPad * 0.86);
    const maxByWidth = Math.max(
      11,
      labelWidth /
        Math.max(
          estimateText(box.name, mapFont, isTop ? 650 : 600, 0.62, isTop ? 0 : 0.04),
          1,
        ),
    );
    const maxSize = Math.min(maxByHeight, maxByWidth);
    const minSize = Math.min(
      maxSize,
      isTop ? 22 : Math.max(11, 17 - d * 2),
    );
    const zoomedSize =
      (isTop ? 15 : 12.5) / Math.min(1, zoom);
    const labelSize = Math.min(
      maxSize,
      Math.max(minSize, zoomedSize),
    );
    const labelY =
      -box.height / 2 + (topPad + labelSize * 0.68) / 2;
    return { meaning, style, d, isTop, rx, topPad, sidePad, labelWidth, labelSize, labelY, canExpand };
  }

  function groupNamePlace(box: (typeof display.containers)[number], zoom: number): NamePlace {
    const { isTop, sidePad, labelSize, labelY } = groupHeader(box, zoom);
    return {
      lines: [{ text: box.name, size: labelSize, y: 0 }],
      x: isTop ? 0 : -box.width / 2 + sidePad,
      y: labelY,
      align: isTop ? "middle" : "start",
      weight: isTop ? 650 : 600,
      spacing: isTop ? 0 : 0.04,
    };
  }

  /** From far away, a top-level parent's name wrapped across its whole box. */
  function overviewNamePlace(box: (typeof display.containers)[number], zoom: number): NamePlace {
    const lines = fitBox(box.name, mapFont, box.width * 0.94, box.height * 0.8, 15 / zoom);
    // Names sit on their baseline, like the ones in group headers, so the two line up when they swap.
    return { lines: lines.map((line) => ({ ...line, y: line.y + line.size * 0.34 })), weight: 700 };
  }

  // From far away, show each top-level parent's name across its whole box instead of tiny names inside it.
  const farOut = !focus && cam.k < OVERVIEW_ZOOM;
  const smallButtons = cam.k < SMALL_BUTTON_ZOOM;
  const handleGroup = shapedGroupId && display.containers.find((box) => box.id === shapedGroupId);
  const handleBox = handleGroup ? gesture.boxOf(handleGroup) : undefined;
  const resizeSide = preview ? gesture.drag.current?.resize?.side : undefined;
  const containers = useMemo(() => !focus &&
    display.containers.map((saved) => {
      const box = gesture.boxOf(saved);
      const { center } = box;
      const { meaning, style, d, isTop, rx, topPad, canExpand } = groupHeader(box);
      const isSelectedBox =
        selectedGroupId === box.id ||
        second === box.id ||
        multiSet.has(box.id) ||
        (pathMode && pathNodeSet.has(box.id));
      const isNeighborBox = neighbors.has(box.id);
      const moving = packMoving || preview?.moving.has(box.id) || preview?.boxes.has(box.id);
      const isReshaping = !!preview?.reshaping.includes(box.id);
      const isDissolving = !!preview?.dissolving.includes(box.id);
      const isJustGrouped = morph?.grouped === box.id;
      const outside = outsideFilter(meaning, connectionFilter);
      const boxDimmed = outside || (activeContainers !== null && !activeContainers.has(box.id));
      const color = boxDimmed ? mutedColor(style.color ?? box.color) : style.color ?? box.color;
      const boxOpacity = outside ? dimmedOpacity.node : boxDimmed ? dimmedOpacity.group : 1;
      const dissolveChipRadius =
        style.shape === "pill" ? 32 : style.shape === "rounded" ? 15 : 0;
      return (
        <g
          key={box.id}
          className={cn("group/node", moving ? boxClassDragging : boxClass)}
          style={{ transform: `translate(${center.x}px, ${center.y}px)` }}
          opacity={boxOpacity}
        >
          <g
            className={cn(
              isJustGrouped && "kg-morph-to-group",
              "transition-transform duration-[220ms] ease-fluid motion-reduce:transition-none",
            )}
            style={{
              transformOrigin: "0 0",
              transform: isDissolving ? "scale(0.97)" : undefined,
            }}
          >
            <path
              data-cluster={box.id}
              d={outline(box.width, box.height, rx, style.shape)}
              fill={color}
              fillOpacity={
                isDissolving
                  ? 0.04
                  : style.fill === "none" ? 0 : style.fill === "solid" ? .22 : isSelectedBox
                    ? Math.min(0.18, 0.09 + d * 0.02)
                    : Math.min(0.13, 0.04 + d * 0.018)
              }
              {...borderStroke(
                isDissolving ? "dashed" : style.border,
                color,
                preview?.target === box.id || isDissolving || isReshaping
                  ? "var(--mint)"
                  : isSelectedBox || isNeighborBox ? color : undefined,
              )}
              strokeOpacity={
                preview?.target === box.id ? 1 : isDissolving
                  ? 0.72
                  : isSelectedBox || isReshaping
                    ? 0.9
                    : isNeighborBox
                      ? 0.72
                      : Math.min(0.6, 0.28 + d * 0.08)
              }
              strokeWidth={
                preview?.target === box.id ? 5 / cam.k : isDissolving
                  || isReshaping ? Math.max(1.8, 2.5 / cam.k)
                  : Math.max(0.9, 2.2 - d * 0.35)
              }
              style={lightModeStyle({
                edge: color,
                width: Math.max(1.6, 2.6 - d * 0.35),
                wash: isSelectedBox ? 0.34 : Math.min(0.26, 0.16 + d * 0.04),
              })}
              className={cn(
                moving ? "cursor-pointer" : boxRectClass,
                preview?.target !== box.id && !isDissolving && !isReshaping && style.border !== "none" && "light-edge",
                !isDissolving && style.fill !== "none" && "light-wash",
              )}
            />
            {isDissolving && (
              <path
                aria-hidden="true"
                d={outline(218, 64, dissolveChipRadius, style.shape)}
                fill="var(--plane)"
                fillOpacity={0.42}
                stroke="var(--mint)"
                strokeOpacity={0.85}
                strokeWidth={2 / cam.k}
                strokeDasharray="6 4"
                className="kg-dissolve-chip pointer-events-none"
              />
            )}
            <Decoration {...{style,meaning}} prefix="map" ink="var(--ink)" x={-box.width/2} y={-box.height/2} width={box.width} groupRadius={rx}/>
            {inlineTitleEdit?.id !== box.id && <MapName
              name={box.name}
              font={mapFont}
              place={(zoom) => groupNamePlace(box, zoom)}
              hidden={farOut}
              appearFrom={isTop ? (zoom) => overviewNamePlace(box, zoom) : undefined}
              data-cluster={box.id}
              fill="var(--ink)"
              fillOpacity={isDissolving ? 0.72 : isTop ? 0.96 : 0.88}
              className={cn(
                "cursor-pointer",
                farOut && "pointer-events-none opacity-0",
                // The name of a top-level parent is taken over by the one drawn across its box.
                !isTop && "transition-opacity duration-150",
              )}
            />}
            {canExpand && (
              // The button places itself in the corner of a 218×64 node; move that corner to the group's.
              <g transform={`translate(${box.width / 2 - 109 - Math.max(4, rx * 0.35)} ${(topPad - box.height) / 2 + 18})`}>
                <NodeExpandButton
                  id={box.id}
                  name={box.name}
                  shape={style.shape}
                  color={color}
                  solid={false}
                  expanded={expandedNodeSet.has(box.id)}
                  small={smallButtons}
                  tabIndex={0}
                  onToggle={toggleNodeDescription}
                  onHoverStart={clearHover}
                />
              </g>
            )}
          </g>
        </g>
      );
    }), [
    // Only outlines drawn while dragging need the exact zoom.
    focus, display, preview, morph, appearance, mapFont, preview ? cam.k : 0, smallButtons, farOut, selectedGroupId, second, multiSet, pathMode,
    pathNodeSet, neighbors, packMoving, connectionFilter, activeContainers, expandedNodeSet, inlineTitleEdit?.id,
  ]);

  // Zoom only changes path numbers. Arrow sizes are controlled by the SVG markers.
  const stepZoom = pathEdgeIndex.size ? cam.k : 1;
  const connections = useMemo(() => {
    const edgeKeys = new Map<string, number>();
    const linkIndices = new Map(focus ? display.related(focus).map((edge, i) => [edge, i]) : []);
    return connectionLayers([...visible]
      .sort((a, b) => {
        const aLit = pathMode
          ? pathEdgeIndex.has(a)
          : a.from === active || a.to === active;
        const bLit = pathMode
          ? pathEdgeIndex.has(b)
          : b.from === active || b.to === active;
        return Number(aLit) - Number(bLit);
      })
      .map((edge) => {
        const { from, to, label: verb, direction } = edge;
        const base = from + "|" + to + "|" + verb;
        const seen = edgeKeys.get(base) ?? 0;
        edgeKeys.set(base, seen + 1);
        const aBounds = focus
          ? coords.get(from)
            ? { center: coords.get(from)!, halfW: 111, halfH: 34 }
            : undefined
          : bounds(from);
        const bBounds = focus
          ? coords.get(to)
            ? { center: coords.get(to)!, halfW: 111, halfH: 34 }
            : undefined
          : bounds(to);
        if (!aBounds || !bBounds) return null;
        const a = aBounds.center;
        const b = bBounds.center;
        const stepNum = pathEdgeIndex.get(edge);
        const lit = pathMode
          ? stepNum !== undefined
          : questionHighlightOn
            ? questionNodeSet.has(from) && questionNodeSet.has(to)
            : from === active || to === active;
        const marker = lit ? "url(#lit)" : "url(#dim)";
        const caption = verb + " " + symbols[direction];
        const captionWidth = focus ? 15 * estimateText(caption, mapFont, 600, 8.2 / 15) + 18 : 0;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const tA =
          1 /
          Math.max(
            Math.abs(dx) / Math.max(aBounds.halfW, 1),
            Math.abs(dy) / Math.max(aBounds.halfH, 1),
            0.001,
          );
        const tB =
          1 /
          Math.max(
            Math.abs(dx) / Math.max(bBounds.halfW, 1),
            Math.abs(dy) / Math.max(bBounds.halfH, 1),
            0.001,
          );
        const x = focus ? a.x + 111 : a.x + dx * tA;
        const y = focus ? a.y : a.y + dy * tA;
        const u = focus ? b.x - 111 : b.x - dx * tB;
        const v = focus ? b.y : b.y - dy * tB;
        const mx = (x + u) / 2;
        const my = (y + v) / 2;
        const linkIndex = focus ? linkIndices.get(edge) ?? -1 : -1;
        const fromEntity = display.entityById.get(from);
        const toEntity = display.entityById.get(to);
        const key = base + "#" + seen;
        return {
          line: (
            <g key={key} pointerEvents="none">
              <path
                d={
                  focus
                    ? `M${x} ${y} C${mx} ${y} ${mx} ${v} ${u} ${v}`
                    : `M${x} ${y}L${u} ${v}`
                }
                fill="none"
                stroke={lit ? accent : "var(--muted)"}
                strokeWidth={
                  stepNum !== undefined ? 2.4 : lit ? 1.45 : 0.8
                }
                vectorEffect="non-scaling-stroke"
                strokeDasharray={
                  direction === "none" ? "6 5" : undefined
                }
                opacity={edgeOpacity({
                  hidden: hideEdges,
                  pathMode,
                  tagOnly: (!!tag && !selectedGroupId) || selecting,
                  lit,
                  hasHighlight: !!active || questionHighlightOn,
                  sameGroup: fromEntity?.groupId === toEntity?.groupId,
                })}
                markerStart={direction === "both" ? marker : undefined}
                markerEnd={direction === "none" ? undefined : marker}
                className="transition-[opacity,stroke,stroke-width] duration-[120ms] ease-fluid starting:opacity-0"
              />
              {stepNum !== undefined && !focus && (
                <g transform={`translate(${mx} ${my})`} className="transition-opacity duration-[120ms] starting:opacity-0">
                  <circle
                    r={Math.min(28, Math.max(14, 12 / stepZoom))}
                    fill="var(--plane)"
                    stroke="var(--mint)"
                    strokeWidth={Math.min(4, Math.max(2, 2 / stepZoom))}
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={Math.min(26, Math.max(13, 12 / stepZoom))}
                    fontWeight="700"
                    fill="var(--mint)"
                  >
                    {stepNum}
                  </text>
                </g>
              )}
            </g>
          ),
          label: focus && (
            <g
              key={key}
              transform={`translate(${mx} ${my})`}
              data-link={linkIndex}
              pointerEvents={hideEdges ? "none" : "all"}
              opacity={hideEdges ? 0 : 1}
              aria-hidden={hideEdges || undefined}
              role="button"
              tabIndex={hideEdges ? -1 : 0}
              className={cn(
                "group/link outline-none transition-opacity duration-[120ms] ease-fluid",
                hideEdges ? "pointer-events-none" : "cursor-pointer",
              )}
              aria-label={
                "Explain " +
                (fromEntity?.name ?? from) +
                " " +
                verb +
                " " +
                (toEntity?.name ?? to)
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  explain(linkIndex);
                }
              }}
            >
              <rect
                x={-captionWidth / 2}
                y="-14"
                stroke={accent}
                strokeWidth="1.5"
                width={captionWidth}
                height="28"
                rx="8"
                fill="var(--plane)"
                className="transition-[stroke-width] duration-150 group-hover/link:[stroke-width:3] group-focus-visible/link:[stroke-width:3]"
              />
              <text
                textAnchor="middle"
                y="5"
                fontSize="15"
                fill="var(--ink)"
                fontWeight="600"
              >
                {caption}
              </text>
            </g>
          ),
        };
      }));
  }, [visible, display, preview, focus, coords, pathMode, pathEdgeIndex, active, questionHighlightOn,
    questionNodeSet, mapFont, accent, hideEdges, tag, selecting, selectedGroupId, stepZoom, chosen, second, onChangeExpanded]);

  // Camera movement periodically re-renders Graph. These parts of the page do not
  // depend on the camera, the viewport size or the hovered concept, so they are built once
  // per change of everything else. Handlers inside read the camera and size through refs.
  const stillDeps = [questionsOpen, panelOpen, clipboard, onCopyNode, model, layout, bundle, canEdit, busy, moves, persist, userState, onUpdateUserState, saved, storageMode, autoFocus, onChangeAutoFocus, expanded, onChangeExpanded, connectionView, largeVisual, chosen, focus, group, query, tag, armed, arrows.on, pathMode, pathFrom, pathTo, pathDirectedOnly, editorMode, openRelations, connectionFilter, onlySelected, preview, tree, confirm, panelKey, accent, last];
  const mapControls = useMemo(() => (
    <>
      <div className={cn(toolCluster, "pointer-events-auto col-start-1 row-start-2 max-w-full flex-wrap justify-between @max-[330px]:gap-0 @max-[330px]:[&_button]:size-7 @[600px]:col-start-2 @[600px]:row-start-1 @[600px]:justify-self-end")} role="group" aria-label="Map controls">
        <div className="relative">
          <IconButton
            icon={SearchIcon}
            label={searchOpen ? "Hide search" : "Search and filter"}
            tooltip={searchOpen ? "Hide search (/)" : "Search and filter (/)"}
            aria-expanded={searchOpen}
            aria-keyshortcuts="/"
            variant="ghost"
            tooltipSide="bottom"
            pressed={searchOpen}
            onClick={() => setSearchOpen((open) => !open)}
          />
          {!searchOpen && (query.trim() !== "" || connectionFilter !== "all") && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0.5 right-0.5 size-2 rounded-full bg-accent"
            />
          )}
        </div>
        {canEdit && (
          <IconButton
            icon={PlusIcon}
            data-tour-add-node
            label="Add node"
            variant="ghost" tooltipSide="bottom"
            disabled={packed || busy}
            onClick={() => {
              void createConceptAt(insertionPoint(selectedGroupId), {
                groupId: selectedGroupId,
                center: true,
              });
            }}
          />
        )}
        {canEdit && (
          <IconButton
            icon={LinkIcon}
            data-tour-relationship
            label="Add relationship"
            variant="ghost" tooltipSide="bottom"
            pressed={editorMode?.kind === "add-rel"}
            onClick={() => {
              showDetails(true);
              setPathMode(false);
              setTag("");
              setEditorMode({
                kind: "add-rel",
                fromId: selectedGroupId || chosen || model.defaultConceptId,
              });
            }}
          />
        )}
        {canEdit && (
          <IconButton
            icon={DrawArrowIcon}
            label="Draw arrows"
            tooltip={arrows.on ? `Stop drawing arrows (${ARROWS_SHORTCUT_KEY})` : `Draw arrows: drag from one node or group to another (${ARROWS_SHORTCUT_KEY})`}
            aria-keyshortcuts={ARROWS_SHORTCUT_KEY}
            variant="ghost" tooltipSide="bottom"
            pressed={arrows.on}
            onClick={arrows.toggle}
          />
        )}
        <AnimatePresence mode="popLayout" initial={false}>
          {deleteTarget && (
            <motion.span
              key="delete-selection"
              className="inline-flex"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.18 }}
            >
              <IconButton
                icon={TrashIcon}
                label={`Delete ${deleteTarget.name}`}
                tooltip={`Delete ${deleteTarget.name} (Backspace)`}
                aria-keyshortcuts="Backspace"
                variant="ghost"
                tooltipSide="bottom"
                className="enabled:hover:bg-danger-soft/10 enabled:hover:text-danger-soft"
                onClick={() => { void deleteSelection(); }}
              />
            </motion.span>
          )}
        </AnimatePresence>
        <IconButton
          icon={RouteIcon}
          data-tour-path
          label="Find path"
          tooltip="Find the shortest chain of relationships between two nodes"
          variant="ghost" tooltipSide="bottom"
          pressed={pathMode}
          onClick={() => {
            setEditorMode(null);
            showDetails(!pathMode);
            togglePathMode();
          }}
        />
        <IconButton
          icon={onlySelected ? EyeOffIcon : EyeIcon}
          label="Selected links only"
          tooltip="Show only links touching the selected term"
          variant="ghost" tooltipSide="bottom"
          pressed={onlySelected}
          onClick={() => {
            restrict(!onlySelected);
            peek("");
          }}
        />
        <IconButton
          icon={LocateIcon}
          label="Auto-focus"
          tooltip="Auto-focus: pan and zoom when selecting groups, selecting a node again, or clearing the selection"
          variant="ghost" tooltipSide="bottom"
          pressed={autoFocus}
          onClick={() => onChangeAutoFocus(!autoFocus)}
        />
        <IconButton icon={MaximizeIcon} label="Show the whole map" variant="ghost" tooltipSide="bottom" onClick={() => overview()} />
        {/* While packed, the solid checkmark joins the pack button as one split button. */}
        <span
          role="group"
          aria-label="Packed layout"
          className={cn(
            "inline-flex rounded-control ring-1 transition-shadow duration-200",
            canKeepPacked ? "ring-accent/60" : "ring-transparent",
          )}
        >
          <IconButton
            icon={packed ? ExpandIcon : ShrinkIcon}
            label={packed ? "Unpack groups" : "Pack groups"}
            tooltip={packed
              ? "Unpack groups: return every group to its own place"
              : "Pack groups: gather the groups close together (moving is paused while packed)"}
            variant="ghost" tooltipSide="bottom"
            pressed={packed}
            className={cn(canKeepPacked && "rounded-r-none")}
            onClick={togglePack}
          />
          <AnimatePresence initial={false}>
            {canKeepPacked && (
              <motion.span
                key="keep-packed-layout"
                className="inline-flex overflow-hidden rounded-r-control"
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                <IconButton
                  icon={CheckIcon}
                  label="Keep packed layout"
                  tooltip="Keep packed layout: save this arrangement and resume moving"
                  variant="solid"
                  tooltipSide="bottom"
                  className="rounded-l-none focus-visible:-outline-offset-4 focus-visible:outline-on-accent"
                  disabled={busy}
                  onClick={() => void keepPackedLayout()}
                />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        <AnimatePresence mode="popLayout" initial={false}>
          {contextAction && (
            <motion.span
              key={contextAction.key}
              className="inline-flex"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.18 }}
            >
              <IconButton
                icon={contextAction.icon}
                label={contextAction.label}
                variant="ghost" tooltipSide="bottom"
                onClick={() => (tag ? deselect() : leaveFocus())}
              />
            </motion.span>
          )}
        </AnimatePresence>
        <AppearanceSettings value={appearance} onSave={onChangeAppearance} />
        <IconButton
          icon={panelOpen ? PanelRightCloseIcon : PanelRightOpenIcon}
          label={panelOpen ? "Hide details panel" : "Show details panel"}
          tooltip={`${panelOpen ? "Hide" : "Show"} details panel (${DETAILS_PANEL_SHORTCUT_KEY})`}
          aria-keyshortcuts={DETAILS_PANEL_SHORTCUT_KEY}
          variant="ghost"
          tooltipSide="bottom"
          pressed={panelOpen}
          onClick={() => setPanelOpen((open) => !open)}
        />
      </div>
      <AnimatePresence initial={false}>
        {searchOpen && (
          <motion.div
            key="map-search"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: "top right" }}
            className="pointer-events-auto col-span-full row-start-3 @[600px]:row-start-2 flex w-full items-center gap-2 @[600px]:max-w-[440px] @[600px]:justify-self-end"
          >
            <div className="relative min-w-0 flex-1 rounded-xl bg-surface shadow-raised">
              <SearchIcon
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
              />
              <Combobox
                ref={searchInput}
                aria-label="Search nodes and groups"
                placeholder={pathMode ? (!pathFrom ? "Start" : "Destination") : "Search or #tag"}
                value={query}
                onChange={search}
                filter={false}
                autoHighlight
                limit={searchLimit}
                emptyMessage="No match found."
                options={
                  query
                    ? matches.map((c) => ({
                        value: c.id,
                        label: c.name,
                        hint: lowerQuery.startsWith("#")
                          ? (tags[c.id] ?? [])
                              .map((t) => formatTag(t, model))
                              .filter((t) => t.startsWith(lowerQuery))
                              .join(" ")
                          : c.kind === "group" ? "Group" : c.groupName,
                      }))
                    : []
                }
                onSelect={({ value }) => {
                  search("");
                  if (pathMode) pick(value);
                  else {
                    exploreNode(value);
                    setSearchOpen(false);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    if (query) search("");
                    else setSearchOpen(false);
                  }
                }}
                className={cn("m-0 block h-10 w-full cursor-text rounded-xl pl-9 text-base", query && "pr-9")}
                listClassName="max-h-[55vh] max-w-[calc(100vw-16px)]"
              />
              {query && (
                <IconButton icon={XIcon} label="Clear search" size="sm" variant="ghost"
                  className="absolute top-1.5 right-1.5"
                  onClick={() => { search(""); searchInput.current?.focus(); }} />
              )}
            </div>
            <Select<ConnectionFilter>
              aria-label="Filter connections"
              size="lg"
              placement="bottom-end"
              className="w-32 max-w-[44%] shrink-0 text-sm shadow-raised"
              listClassName="max-w-[calc(100vw-16px)]"
              value={connectionFilter}
              options={[
                { value: "all", label: "All links" },
                { value: "concept", label: "Concepts" },
                { value: "thing", label: "Things" },
              ]}
              onChange={(next) => {
                setConnectionFilter(next);
                peek("");
                if (focus) frame([...neighborhood(filterConnections(layout, next), focus).values()], 0, true);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  ), [...stillDeps, searchOpen, packed, canKeepPacked, appearance, onChangeAppearance, deleteTarget]);
  const pathBar = useMemo(() => (
    <>
      <AnimatePresence initial={false}>
        {pathMode && (
          <motion.div
            key="path"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div
              role="region"
              aria-label="Shortest path explorer"
              className="mb-3.5 flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-[color-mix(in_srgb,var(--mint)_5%,var(--plane))] px-[18px] py-3.5"
            >
              <Select
                aria-label="Path start"
                placeholder="Start"
                value={pathFrom}
                onChange={setPathFrom}
                options={pathOptions}
                size="lg"
                className="min-w-[170px] flex-[1_1_200px]"
                listClassName="max-h-[50vh]"
              />
              <IconButton
                icon={GitCompareArrowsIcon}
                label="Swap start and destination"
                size="lg"
                disabled={!pathFrom && !pathTo}
                onClick={() => {
                  setPathFrom(pathTo);
                  setPathTo(pathFrom);
                }}
              />
              <Select
                aria-label="Path destination"
                placeholder="Destination"
                value={pathTo}
                onChange={setPathTo}
                options={pathOptions}
                size="lg"
                className="min-w-[170px] flex-[1_1_200px]"
                listClassName="max-h-[50vh]"
              />
              <IconButton
                icon={ArrowBigRightIcon}
                data-tour-directed
                label="Follow arrows only"
                tooltip="Follow arrows only in their forward direction"
                size="lg"
                pressed={pathDirectedOnly}
                onClick={() => setPathDirectedOnly((d) => !d)}
              />
              <IconButton icon={XIcon} label="Close path finder" size="lg" onClick={() => setPathMode(false)} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  ), stillDeps);
  const panelBody = useMemo(() => (
    <>
          {editorMode?.kind === "add-qa-note" ? (
            <AddQaNoteForm
              entityName={editorMode.entityName}
              onCancel={() => setEditorMode(null)}
              onSave={async (item) => {
                const nextBundle = addQaOrNoteToBundle(
                  bundle,
                  editorMode.entityId,
                  item,
                );
                const res = await onSaveBundle(nextBundle);
                if (res.ok) setEditorMode(null);
                return res;
              }}
            />
          ) : editorMode?.kind === "edit-group" &&
          model.entityById.get(editorMode.groupId) ? (
            <GroupEditorForm
              slug={model.subject.slug}
              onPreview={onPreview}
              tree={tree}
              group={model.entityById.get(editorMode.groupId)!}
              busy={busy}
              canEdit={canEdit}
              canUpload={canEdit && storageMode === "disk"}
              onDelete={() => changeKind(pin(bundle, model), editorMode.groupId, true)}
              onCancel={() => setEditorMode(null)}
              onSave={async (draft, kind) => {
                const nextBundle = updateGroupInBundle(
                  kind === "concept" ? pin(bundle, model) : bundle,
                  editorMode.groupId,
                  draft,
                );
                if (kind === "concept") return changeKind(nextBundle, editorMode.groupId, false, true);
                const res = await onSaveBundle(nextBundle);
                if (res.ok) {
                  cleanupRemovedAttachments(bundle, nextBundle);
                }
                return res;
              }}
            />
          ) : editorMode?.kind === "edit-concept" ? (
            <NodeEditorForm
              tree={tree}
              busy={busy}
              canEdit={canEdit}
              canUpload={canEdit && storageMode === "disk"}
              model={model}
              onPreview={onPreview}
              concept={model.conceptById.get(editorMode.conceptId)}
              selectName={editorMode.selectName}
              onCancel={() => setEditorMode(null)}
              onSave={async (draft, kind) => {
                let nextBundle = updateConceptInBundle(
                  pin(bundle, model),
                  editorMode.conceptId,
                  draft,
                );
                const old = model.conceptById.get(editorMode.conceptId)!;
                let nextMoves = moves;
                let createdGroupId: string | undefined;
                if (draft.newGroupName || draft.groupId !== (old.subgroupId ?? old.groupId)) {
                  const point = insertionPoint(draft.newGroupName ? "" : draft.groupId);
                  nextBundle = settleEdit(place(nextBundle, old.id, point), model, old.id);
                  // Creating a destination is a structural edit. Undo only the
                  // move, leaving the new group available at the same spot.
                  if (draft.newGroupName) {
                    const newGroup = nextBundle.subject.groups.at(-1)!;
                    createdGroupId = newGroup.id;
                    const before = place({
                      ...pin(bundle, model),
                      subject: { ...bundle.subject, groups: [...bundle.subject.groups, newGroup] },
                    }, newGroup.id, point);
                    nextMoves = recordMove(noMoves, before);
                  } else nextMoves = recordMove(moves, bundle);
                }
                if (kind === "group") return changeKind(nextBundle, old.id, false, true);
                const res = await onSaveBundle(nextBundle, nextMoves);
                if (res.ok) {
                  onNodeSaved();
                  cleanupRemovedAttachments(bundle, nextBundle);
                  return { ...res, createdGroupId };
                }
                return res;
              }}
              onDelete={async () => {
                const nextBundle = deleteConceptFromBundle(
                  pin(bundle, model),
                  editorMode.conceptId,
                );
                const res = await onSaveBundle(settleEdit(nextBundle, model, editorMode.conceptId), noMoves);
                if (res.ok) {
                  cleanupRemovedAttachments(bundle, nextBundle);
                  setEditorMode(null);
                  choose(nextBundle.concepts.concepts[0]?.id ?? "");
                  isolate("");
                }
                return res;
              }}
            />
          ) : second && !canEdit ? (
            <>
              <h2 className={heading}>{headingName(chosen)} · {headingName(second)}</h2>
              <p className={reading}>This graph is read-only.</p>
              <Button onClick={clearPair}>Cancel</Button>
            </>
          ) : editorMode?.kind === "add-rel" ? (
            <RelationshipEditorForm
              key={(editorMode.fromId ?? "") + ":" + (editorMode.fixedTo ?? "")}
              model={model}
              canUpload={canEdit && storageMode === "disk"}
              initialFrom={editorMode.fromId}
              fixedTo={editorMode.fixedTo}
              onCancel={() => setEditorMode(null)}
              onSave={async (rel) => {
                const nextBundle = addRelationshipToBundle(bundle, rel);
                const res = await onSaveBundle(nextBundle);
                if (res.ok) {
                  setEditorMode(null);
                  choose(rel.from);
                  if (second) arm(rel.from);
                }
                return res;
              }}
            />
          ) : editorMode?.kind === "edit-rel" ? (
            <RelationshipEditorForm
              model={model}
              canUpload={canEdit && storageMode === "disk"}
              relationship={editorMode.rel}
              onCancel={() => setEditorMode(null)}
              onSave={async (nextRel) => {
                const nextBundle = updateRelationshipInBundle(
                  bundle,
                  editorMode.rel,
                  nextRel,
                );
                const res = await onSaveBundle(nextBundle);
                if (res.ok) {
                  cleanupRemovedAttachments(bundle, nextBundle);
                  setEditorMode(null);
                }
                return res;
              }}
              onDelete={async () => {
                const nextBundle = deleteRelationshipFromBundle(
                  bundle,
                  editorMode.rel,
                );
                const res = await onSaveBundle(nextBundle);
                if (res.ok) {
                  cleanupRemovedAttachments(bundle, nextBundle);
                  setEditorMode(null);
                }
                return res;
              }}
            />
          ) : pathMode ? (
            pathPanel()
          ) : !chosen && !tag ? (
            overviewPanel()
          ) : panelTag ? (
            tagPanel(panelTag)
          ) : (
            termPanel()
          )}
    </>
  ), [...stillDeps, openGroups, journey.aside, onNodeSaved]);

  return (
    // Fills the space App leaves under its header; the map takes whatever the bars above it don't use.
    <div className="atlas min-[881px]:flex min-[881px]:min-h-0 min-[881px]:flex-1 min-[881px]:flex-col">
      {notice && !saveError && (
        <div role="status" className="pointer-events-none fixed bottom-5 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-card border border-line bg-surface px-4 py-3 text-sm wrap-anywhere text-ink shadow-popover">
          {notice.message}
        </div>
      )}
      {journey.nav}
      {pathBar}
      <Split
        guide={journey.on || pathMode}
        leftOpen={questionsOpen}
        rightOpen={panelOpen}
        left={
          <QuestionsPane
            model={model}
            bundle={bundle}
            canEdit={canEdit}
            busy={busy}
            tourScene={tourScene}
            open={questionsOpen}
            selectedQuestionId={selectedQuestionId}
            onSelectQuestion={setSelectedQuestionId}
            onClose={closeQuestions}
            onJumpToEntity={jumpToEntity}
            onEditEntity={editEntity}
            onCreateNodeFromQuestion={createNodeFromQuestion}
            onCreateRelationshipFromQuestion={createRelationshipFromQuestion}
            onSaveBundle={saveFromQuestions}
          />
        }
      >
        <div className="@container relative flex min-w-0 min-h-0 flex-col bg-canvas max-[881px]:col-start-1 max-[881px]:row-start-3">
          <div className="pointer-events-none z-10 shrink-0 p-2 @[600px]:absolute @[600px]:inset-x-3.5 @[600px]:top-3.5 @[600px]:p-0">
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-1.5 @[600px]:grid-cols-[1fr_auto] @[600px]:gap-2">
              <div className="col-start-1 row-start-1 flex flex-wrap gap-1 @[600px]:gap-2 [&>*]:pointer-events-auto">
                <div className={toolCluster} role="group" aria-label="Questions pane">
                  <div className="relative">
                    <IconButton
                      icon={CircleHelpIcon}
                      data-tour-show-questions={!questionsOpen || undefined}
                      label={questionsOpen ? "Hide questions" : "Show questions"}
                      tooltip={
                        openQuestionCount > 0
                          ? `Questions (${openQuestionCount} open)`
                          : "Questions"
                      }
                      tooltipSide="bottom"
                      variant="ghost"
                      pressed={questionsOpen}
                      onClick={() => onChangeQuestionsOpen(!questionsOpen)}
                    />
                    {openQuestionCount > 0 && !questionsOpen && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0.5 right-0.5 size-2 rounded-full bg-warning"
                      />
                    )}
                  </div>
                </div>
                {journey.start && <div className={toolCluster} role="group" aria-label="Guided tour">{journey.start}</div>}
                <div className={toolCluster} role="group" aria-label="View history">
                  <IconButton icon={ArrowLeftIcon} label="Back" tooltipSide="bottom" variant="ghost"
                    disabled={navigationDisabled || !last} onClick={() => navigate("back")} />
                  <IconButton icon={ArrowRightIcon} label="Forward" tooltipSide="bottom" variant="ghost"
                    disabled={navigationDisabled || !history.forward.length} onClick={() => navigate("forward")} />
                </div>
                {canEdit && <div className={toolCluster} role="group" aria-label="Move history">
                  <IconButton
                    icon={UndoIcon}
                    label="Undo move"
                    tooltip="Undo move (Ctrl or ⌘ + Z)"
                    tooltipSide="bottom"
                    variant="ghost"
                    disabled={!canModifyMap || !moves.undo.length}
                    aria-keyshortcuts="Control+Z Meta+Z"
                    onClick={() => step("undo")}
                  />
                  <IconButton
                    icon={RedoIcon}
                    label="Redo move"
                    tooltip="Redo move (Ctrl or ⌘ + Shift + Z, or Ctrl + Y)"
                    tooltipSide="bottom"
                    variant="ghost"
                    disabled={!canModifyMap || !moves.redo.length}
                    aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
                    onClick={() => step("redo")}
                  />
                </div>}
                {canEdit && clipboard && (
                  <div className={toolCluster}>
                    <Button
                      variant="ghost"
                      title={editorMode ? "Save or cancel your edits before pasting" : "Paste “" + clipboard.name + "”"}
                      aria-keyshortcuts="Control+V Meta+V"
                      disabled={!canModifyMap}
                      onClick={pasteSelection}
                    >
                      Paste
                    </Button>
                  </div>
                )}
              </div>
              {mapControls}
            </div>
          </div>
        <div
          data-tour-grid
          ref={bindSurface}
          className={cn(
            "space relative overflow-clip bg-[color-mix(in_srgb,var(--plane)_42%,var(--bg))]",
            "min-h-0 flex-1",
          )}
        >
          <div
            ref={camera.grid}
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 bg-[radial-gradient(color-mix(in_srgb,var(--muted)_17%,transparent)_1px,transparent_1.2px)] transition-opacity duration-300 motion-reduce:transition-none",
              appearance.showGrid ? "opacity-100" : "opacity-0",
            )}
            style={{
              backgroundSize:
                Math.max(13, dot) + "px " + Math.max(13, dot) + "px",
              backgroundPosition: cam.x + "px " + cam.y + "px",
            }}
          />
          <LiveZoom value={camera.liveZoom}><svg
            ref={camera.layer}
            role="group"
            aria-label="Interactive mind map"
            className={cn(
              "absolute block touch-none select-none",
              resizeSide ? resizeCursors[resizeSide] : gesture.box ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing",
              arrows.on && !spaceHeld && "[&_[data-concept]]:cursor-crosshair! [&_[data-cluster]]:cursor-crosshair!",
              (spaceHeld || gesture.box) && "[&_*]:cursor-[inherit]!",
            )}
            style={{
              fontFamily: mapFonts[mapFont].family,
              inset: -overscan,
              width: `calc(100% + ${2 * overscan}px)`,
              height: `calc(100% + ${2 * overscan}px)`,
              transformOrigin: `${overscan}px ${overscan}px`,
              willChange: "transform",
              overflow: "visible",
            }}
            onMouseDown={(e) => { clickCount.current = e.detail; }}
            onPointerDown={(e) => {
              clickCount.current = 0;
              stopGlide();
              if (
                document.activeElement instanceof HTMLElement &&
                document.activeElement.closest("[data-inline-title-editor]")
              ) {
                document.activeElement.blur();
              }
              if (e.target !== e.currentTarget) emptyClicks.current = 0;
              if (spaceHeld || !arrows.start(e)) gesture.start(e);
            }}
            onDoubleClick={(e) => {
              // Pointer capture sends node clicks to the SVG too.
              if (emptyClicks.current < 2 || !canEdit || busy || packed || editorMode || pathMode || focus) return;
              emptyClicks.current = 0;
              stopGlide();
              const rect = e.currentTarget.parentElement!.getBoundingClientRect();
              void createConceptAt({
                x: (e.clientX - rect.left - camRef.current.x) / camRef.current.k,
                y: (e.clientY - rect.top - camRef.current.y) / camRef.current.k,
              });
            }}
            onPointerMove={(e) => { if (!arrows.move(e)) gesture.update(e); }}
            onPointerLeave={arrows.leave}
            onPointerCancel={(e) => { firstNode.current.id = ""; arrows.cancel(e); gesture.cancel(e); }}
            onLostPointerCapture={(e) => { arrows.cancel(e); gesture.cancel(e); }}
            onPointerUp={(e) => {
              if (arrows.finish(e)) {
                firstNode.current.id = "";
                return;
              }
              if (gesture.finish(e)) {
                const hit = document.elementFromPoint(e.clientX, e.clientY);
                const node = hit?.closest("[data-concept],[data-cluster],[data-link],[data-arrow]");
                emptyClicks.current = node ? 0 : emptyClicks.current + 1;
                // Capture retargets clicks to the SVG. Auto-focus can move the
                // first node away from the pointer before the second release.
                const id = node?.getAttribute("data-concept") ?? node?.getAttribute("data-cluster") ?? "";
                const eligible = !pathMode && !e.shiftKey;
                const first = firstNode.current;
                const target = doubleClickTarget(first.id, id, clickCount.current, eligible, first.moved);
                firstNode.current = {
                  id: eligible && clickCount.current === 1 ? id : "",
                  moved: autoFocus && (!!focus || armed === id || !!node?.hasAttribute("data-cluster")),
                  onTitle: !!hit?.hasAttribute("data-entity-title"),
                };
                if (target && model.entityById.has(target)) {
                  emptyClicks.current = 0;
                  if (doubleClickAction(canModifyMap, first.onTitle) === "rename") startInlineTitleRename(target);
                  else open(target);
                } else if (node?.hasAttribute("data-arrow"))
                  selectArrow(node.getAttribute("data-arrow")!);
                else if (node?.hasAttribute("data-link"))
                  explain(Number(node.getAttribute("data-link")));
                else if (node?.hasAttribute("data-concept"))
                  pick(node.getAttribute("data-concept")!, e.shiftKey);
                else if (node) {
                  const clusterId = node.getAttribute("data-cluster")!;
                  if (clusterClickAction(pathMode, e.shiftKey) === "pick") pick(clusterId, e.shiftKey);
                  else filterBy("@" + clusterId);
                } else deselect();
              } else {
                firstNode.current.id = "";
                emptyClicks.current = 0;
              }
            }}
          >
            <TextureDefs prefix="map"/>
            <defs>
              {["dim", "lit"].map((v, i) => (
                <marker
                  key={v}
                  id={v}
                  markerWidth={Math.min(26, (i ? 10 : 5.5) / cam.k)}
                  markerHeight={Math.min(26, (i ? 10 : 5.5) / cam.k)}
                  viewBox="0 0 16 16"
                  refX="15"
                  refY="8"
                  orient="auto-start-reverse"
                  markerUnits="userSpaceOnUse"
                >
                  <path
                    d="M0 0L16 8L0 16L3 8Z"
                    fill={i ? accent : "var(--muted)"}
                    className="transition-[fill] duration-[120ms]"
                  />
                </marker>
              ))}
            </defs>
            <g
              key={focus || "map"}
              transform={cameraTransform(cam)}
              className="transition-opacity duration-[120ms] ease-fluid starting:opacity-0"
            >
              {containers}
              {!focus && preview?.guides.length ? (
                <g aria-hidden="true" className="pointer-events-none">
                  {preview.guides.map((guide) => {
                    const isV = guide.axis === "vertical";
                    const tick = 4.5 / cam.k;
                    const dotR = 3.2 / cam.k;
                    return (
                      <g
                        key={`${guide.axis}:${guide.targetId}:${Math.round(guide.at * 100)}`}
                        className="transition-opacity duration-150 ease-fluid starting:opacity-0"
                      >
                        <line
                          x1={isV ? guide.at : guide.from}
                          y1={isV ? guide.from : guide.at}
                          x2={isV ? guide.at : guide.to}
                          y2={isV ? guide.to : guide.at}
                          stroke="var(--mint)"
                          strokeWidth={1.6}
                          strokeDasharray="6 4"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                        {[guide.from, guide.to].map((end, i) => (
                          <line
                            key={i}
                            x1={isV ? guide.at - tick : end}
                            y1={isV ? end : guide.at - tick}
                            x2={isV ? guide.at + tick : end}
                            y2={isV ? end : guide.at + tick}
                            stroke="var(--mint)"
                            strokeWidth={1.4}
                            strokeLinecap="round"
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                        {guide.anchors.map((pos, i) => (
                          <circle
                            key={i}
                            cx={isV ? guide.at : pos}
                            cy={isV ? pos : guide.at}
                            r={dotR}
                            fill="var(--mint)"
                            stroke="var(--plane)"
                            strokeWidth={1.5}
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                      </g>
                    );
                  })}
                </g>
              ) : null}
              {connections}
              <ArrowLayer arrows={arrows.list} boxes={arrowBoxes} instant={!!preview || packMoving} lit={litNodes}
                selectedId={arrows.selected?.id ?? ""} onSelect={arrows.editable ? selectArrow : undefined}
                nameOf={nodeName} spot={arrowSpot} />
              {handleBox && (!preview || preview.reshaping.includes(handleBox.id) && !preview.stretching) && (
                <GroupHandles id={handleBox.id} box={handleBox} radius={groupHeader(handleBox).rx} active={resizeSide}
                  className={packMoving || preview ? undefined : boxClass} />
              )}
              {(() => {
                const rawNodes = focus ? [...display.entityById.values()] : display.concepts;
                const expandedFirst = expandedNodes.length > 0
                  ? [
                      ...rawNodes.filter((c) => !expandedNodeSet.has(c.id)),
                      ...expandedNodes
                        .map((id) => rawNodes.find((c) => c.id === id))
                        .filter((c): c is (typeof rawNodes)[number] => !!c),
                    ]
                  : rawNodes;
                const orderedNodes = !focus && preview?.moving.size
                  ? [...expandedFirst].sort(
                      (a, b) => Number(preview.moving.has(a.id)) - Number(preview.moving.has(b.id)),
                    )
                  : expandedFirst;
                return orderedNodes.map((c) => {
                  const point = coords.get(c.id);
                  if (!point) return null;
                  const p = gesture.position(c.id, point);
                  const x = cam.x + p.x * cam.k;
                  const y = cam.y + p.y * cam.k;
                  const outsideBy = Math.max(
                    Math.max(-x, x - size.w) - 111 * cam.k,
                    Math.max(-y, y - size.h) - 34 * cam.k,
                  );
                  const isEditingTitle = inlineTitleEdit?.id === c.id;
                  if (surface && outsideBy > drawnMargin(size) && !isEditingTitle) return null;
                  const isExpanded = expandedNodeSet.has(c.id);
                  const canExpand = hasInlineDescription(c);
                  const isPathEndpoint =
                    pathMode &&
                    (c.id === pathFrom ||
                      c.id === pathTo ||
                      (pathResult.kind === "found" &&
                        (c.id === pathResult.startId ||
                          c.id === pathResult.endId)));
                  const isOnPath = pathMode && pathNodeSet.has(c.id);
                  const isQuestionNode = questionHighlightOn && questionNodeSet.has(c.id);
                  const isNeighbor = neighbors.has(c.id);
                  const isGroupTarget = !!preview?.targetIsConcept && preview.target === c.id;
                  const isJustDissolved = !!morph?.dissolved.includes(c.id);
                  const current = pathMode
                    ? isPathEndpoint
                    : tag
                      ? display.matchesTag(tree, c.id, tag)
                      : c.id === active || c.id === second || multiSet.has(c.id);
                  const opacity = isGroupTarget || isExpanded || isEditingTitle
                    ? 1
                    : nodeOpacity({
                        outside: outsideFilter(c.meaning, connectionFilter),
                        pathMode,
                        isOnPath,
                        hasTag: !!tag || selecting,
                        questionHighlight: questionHighlightOn,
                        isQuestionNode,
                        hasActive: !!active,
                        current,
                        isNeighbor,
                      });
                  const dimmed = opacity < 1;
                  return (
                    <g
                      key={c.id}
                      className={focus || packMoving || preview?.moving.has(c.id) ? nodeClassStill : nodeClassMoving}
                      style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
                      onPointerEnter={() => peekSoon(c.id)}
                      onPointerLeave={() => peekSoon("")}
                      role="button"
                      tabIndex={outsideBy > 0 ? -1 : 0}
                      aria-hidden={outsideBy > 0 || undefined}
                      aria-label={c.name}
                      opacity={opacity}
                      aria-pressed={!pathMode && !tag && (c.id === chosen || c.id === second || multiSet.has(c.id))}
                      data-concept={c.id}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          pick(c.id, e.shiftKey);
                        }
                      }}
                    >
                      {isGroupTarget && (
                        <path
                          aria-hidden="true"
                          d={outline(266, 138, 17, appearance[c.meaning].shape)}
                          fill="var(--mint)"
                          fillOpacity={0.12}
                          stroke="var(--mint)"
                          strokeOpacity={0.95}
                          strokeWidth={3 / cam.k}
                          strokeDasharray="8 5"
                          className="kg-group-cradle pointer-events-none"
                        />
                      )}
                      <g
                        className={cn(
                          isJustDissolved && "kg-morph-to-node",
                          "transition-transform duration-200 ease-fluid motion-reduce:transition-none",
                        )}
                        style={{
                          transformOrigin: "0 0",
                          transform: isGroupTarget ? "scale(1.04)" : undefined,
                        }}
                      >
                        <NodeFace style={appearance[c.meaning]} meaning={c.meaning} inherited={c.color}
                          font={mapFont} prefix="map" name={c.name} current={current}
                          highlighted={highlightNode(!!focus, isNeighbor, isOnPath) || isQuestionNode || isGroupTarget}
                          unresolved={isUnresolvedNode({ kind: "kind" in c ? c.kind : "concept", definition: c.definition })}
                          muted={dimmed}
                          hideLabel={isEditingTitle}
                          fadeLabel={farOut && "groupId" in c && !!c.groupId}/>
                        {isEditingTitle && inlineTitleEdit && (
                          <InlineNodeTitleInput
                            id={c.id}
                            initialValue={inlineTitleEdit.initialValue}
                            fallback={inlineTitleEdit.fallback}
                            mode={inlineTitleEdit.mode}
                            zoom={Math.min(1, cam.k)}
                            font={mapFont}
                            ink={
                              current || appearance[c.meaning].fill === "solid"
                                ? contrast(appearance[c.meaning].color ?? c.color)
                                : "var(--ink)"
                            }
                            here={namingContext}
                            onCommit={(draft) => {
                              void commitInlineTitle(inlineTitleEdit, draft);
                            }}
                            onReuse={(source) => {
                              cancelInlineTitle(c.id);
                              void reuseNode(bundle, c.id, source).then((res) => { if (res.ok) onNodeSaved(); });
                            }}
                            onCancel={() => cancelInlineTitle(c.id)}
                          />
                        )}
                        {canExpand && (
                          <NodeExpandButton
                            id={c.id}
                            name={c.name}
                            shape={appearance[c.meaning].shape}
                            color={appearance[c.meaning].color ?? c.color}
                            solid={current || appearance[c.meaning].fill === "solid"}
                            expanded={isExpanded}
                            small={smallButtons}
                            tabIndex={outsideBy > 0 ? -1 : 0}
                            onToggle={toggleNodeDescription}
                            onHoverStart={clearHover}
                          />
                        )}
                      </g>
                    </g>
                  );
                });
              })()}
              {!focus && display.containers.filter((box) => box.depth === 0 && inlineTitleEdit?.id !== box.id).map((saved) => {
                const box = gesture.boxOf(saved);
                const { center } = box;
                const dimmed = activeContainers !== null && !activeContainers.has(box.id);
                return (
                  <g key={box.id} aria-hidden="true" opacity={dimmed ? 0.45 : 1} display={farOut ? undefined : "none"}
                    transform={`translate(${center.x} ${center.y})`} className="pointer-events-none">
                    <MapName name={box.name} font={mapFont} hidden={!farOut}
                      place={(zoom) => overviewNamePlace(box, zoom)}
                      appearFrom={(zoom) => groupNamePlace(box, zoom)}
                      fill="var(--ink)" stroke="var(--plane)" strokeWidth={4.4} strokeLinejoin="round" paintOrder="stroke" />
                  </g>
                );
              })}
              {!focus && inlineTitleEdit && display.containers.filter((b) => b.id === inlineTitleEdit.id).map((box) => {
                const { isTop, sidePad, labelWidth, labelSize, labelY } = groupHeader(box);
                const center = gesture.position(box.id, box.center);
                const x = isTop ? center.x : center.x - box.width / 2 + sidePad + labelWidth / 2;
                return (
                  <g key={box.id} style={{ transform: `translate(${x}px, ${center.y + labelY - labelSize * 0.34}px)` }}>
                    <InlineNodeTitleInput
                      id={box.id}
                      initialValue={inlineTitleEdit.initialValue}
                      fallback={inlineTitleEdit.fallback}
                      mode={inlineTitleEdit.mode}
                      font={mapFont}
                      ink="var(--ink)"
                      width={labelWidth}
                      fontSize={labelSize}
                      align={isTop ? "center" : "left"}
                      onCommit={(draft) => void commitInlineTitle(inlineTitleEdit, draft)}
                      onCancel={() => cancelInlineTitle(box.id)}
                    />
                  </g>
                );
              })}
              <g data-expanded-descriptions>
                <AnimatePresence>
                  {expandedNodes.map((id) => {
                    const entity = display.entityById.get(id);
                    // On the full map a group is a box, so its description opens just under its name.
                    const saved = focus ? undefined : display.containers.find((b) => b.id === id);
                    const box = saved && gesture.boxOf(saved);
                    const point = saved?.center ?? coords.get(id);
                    if (!entity || !point || !(hasInlineDescription(entity) || writingNodes.has(id))) return null;
                    const center = gesture.position(id, point);
                    const p = box
                      ? { x: center.x, y: center.y - box.height / 2 + groupHeader(box).topPad - 34 }
                      : center;
                    const x = cam.x + p.x * cam.k;
                    const y = cam.y + p.y * cam.k;
                    const outsideBy = Math.max(
                      Math.max(-x, x - size.w) - 400 * cam.k,
                      Math.max(-y - DESCRIPTION_REACH * cam.k, y - size.h) - 40 * cam.k,
                    );
                    if (surface && outsideBy > drawnMargin(size)) return null;
                    return (
                      <InlineDescriptionCard
                        key={id}
                        id={id}
                        name={entity.name}
                        definition={entity.definition ?? ""}
                        color={entity.color}
                        position={p}
                        canEdit={canModifyMap}
                        startInEditor={writingNodes.has(id)}
                        onEditStart={promoteNodeDescription}
                        onEmptyClose={closeEmptyDescription}
                        onSaveDefinition={async (entityId, nextDefinition) => {
                          const nextBundle = updateEntityDefinitionInBundle(bundle, entityId, nextDefinition);
                          const res = await onSaveBundle(nextBundle);
                          if (res.ok && model.conceptById.has(entityId)) onNodeSaved();
                          return res;
                        }}
                        onHoverStart={clearHover}
                        onCaretMove={followCaret}
                      />
                    );
                  })}
                </AnimatePresence>
              </g>
              <ArrowSketchLayer sketch={arrows.sketch} boundsOf={arrowBox} outlineOf={outlineAround} />
              <CompactButton box={compactable && !preview && !packMoving ? handleBox : undefined}
                disabled={busy} onCompact={compactSelection} />
              {gesture.box && (
                <g aria-hidden="true" className="pointer-events-none" fill="var(--mint)" fillOpacity={0.1} stroke="var(--mint)">
                  {/* Shows that the press was held long enough, then fades once the box is drawn. */}
                  <circle
                    cx={gesture.box[0].x}
                    cy={gesture.box[0].y}
                    r={11 / cam.k}
                    vectorEffect="non-scaling-stroke"
                    className={cn(
                      "transition-opacity duration-200 ease-fluid starting:opacity-0 motion-reduce:transition-none",
                      gesture.box[0] === gesture.box[1] ? "opacity-60" : "opacity-0",
                    )}
                  />
                  <path
                    d={`M${gesture.box[0].x} ${gesture.box[0].y}H${gesture.box[1].x}V${gesture.box[1].y}H${gesture.box[0].x}Z`}
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              )}
            </g>
          </svg></LiveZoom>
          <AnimatePresence>
            {arrows.selected && arrowBoxes.has(arrows.selected.from) && arrowBoxes.has(arrows.selected.to) && (
              <ArrowControls
                key={arrows.selected.id}
                arrow={arrows.selected}
                angle={forwardAngle(arrowBoxes.get(arrows.selected.from)!, arrowBoxes.get(arrows.selected.to)!)}
                from={nodeName(arrows.selected.from)}
                to={nodeName(arrows.selected.to)}
                spot={arrowSpot}
                camera={camRef}
                size={sizeRef}
                follow={camera.follow}
                docked={arrows.on}
                onChange={arrows.change}
                onRemove={arrows.remove}
              />
            )}
          </AnimatePresence>
          <AnimatePresence>
            {hovered && hoveredPoint && !preview && !expandedNodeSet.has(hovered.id) && (
              <motion.div
                ref={camera.tooltip}
                key={hovered.id}
                aria-hidden="true"
                initial={{ opacity: 0, y: 4, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute z-10 max-w-[280px] rounded-card border border-line bg-surface px-3 py-2 font-sans text-sm text-ink shadow-popover"
                style={{
                  left: cam.x + hoveredPoint.x * cam.k,
                  top: cam.y + (hoveredPoint.y - 34) * cam.k - 8,
                  translateX: "-50%",
                  translateY: "-100%",
                }}
              >
                <b className="block font-semibold">{hovered.name}</b>
                <span className="block text-xs text-muted">
                  {[hovered.groupName, ...(tags[hovered.id] ?? []).map((t) => formatTag(t, model))].join(" · ")}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
          <div data-tour-zoom className={cn(toolCluster, "absolute bottom-3.5 left-3.5")}>
            <IconButton icon={ZoomOutIcon} label="Zoom out" variant="ghost" disabled={cam.k <= Math.min(0.075, fitScale)} onClick={() => zoomStep(1 / 1.28)} />
            <Tooltip content="Fit view" describe={false}>
              <button
                type="button"
                data-tour-fit
                aria-label={"Fit view, zoom " + Math.round(cam.k * 100) + "%"}
                className="h-8 min-w-14 cursor-pointer rounded-control px-2 text-sm text-ink tabular-nums transition hover:bg-accent/10 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                onClick={() =>
                  pathMode && pathNodeSet.size > 0
                    ? frame(
                        [...pathNodeSet]
                          .map((id) => layout.boundsById.get(id)?.center)
                          .filter((p): p is Point => !!p),
                        140,
                      )
                    : tag
                      ? frame(
                          tagged.map((c) => layout.points.get(c.id)!),
                          120,
                        )
                      : focus
                        ? frame([...coords.values()])
                        : overview(group)
                }
              >
                <span ref={camera.percentage}>{Math.round(cam.k * 100) + "%"}</span>
              </button>
            </Tooltip>
            <IconButton icon={ZoomInIcon} label="Zoom in" variant="ghost" disabled={cam.k >= 3.5} onClick={() => zoomStep(1.28)} />
          </div>
          <div className="absolute right-2 bottom-3.5 flex flex-col items-end gap-2">
            <AnimatePresence>
              {(preview || busy) && (
                <motion.div
                  key="status"
                  role="status"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.18 }}
                  className="pointer-events-none flex items-center gap-2 rounded-control border border-line bg-surface px-3 py-1.5 text-sm text-muted"
                >
                  {preview ? (
                    <>
                      <span>
                        {preview.stretching ? "Stretch " : preview.reshaping.length ? "Resize " : preview.staying ? "Moving " : preview.targetIsConcept ? "Group under " : "Drop into "}
                        <b className="font-semibold text-ink">
                          {preview.reshaping.length > 1 ? `${preview.reshaping.length} groups` : preview.reshaping.length
                            ? model.groupLabel(preview.reshaping[0])
                            : preview.staying ? `${preview.staying} items` : preview.target
                            ? (model.entityById.get(preview.target)?.name ?? model.groupLabel(preview.target))
                            : "open space"}
                        </b>
                      </span>
                      {!preview.reshaping.length && <>
                        <kbd className="rounded border border-line px-1 font-mono text-[11px]">⇧</kbd>
                        <span className="text-xs">open space</span>
                        {stretchedGroups(model, gesture.drag.current?.ids ?? []).length > 0 && <>
                          <kbd className="rounded border border-line px-1 font-mono text-[11px]">{isMac ? "⌘" : "Ctrl"}</kbd>
                          <span className="text-xs">stretch group</span>
                        </>}
                      </>}
                    </>
                  ) : (
                    <>
                      <LoaderCircleIcon size={15} aria-hidden="true" className="animate-spin" />
                      <span className="sr-only">Saving…</span>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <AnimatePresence>
            {saveError && (
              <motion.div
                key="error"
                role="alert"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="absolute inset-x-3 top-3 z-20 flex items-start gap-2 rounded-card border border-danger-soft/50 bg-surface p-3 text-ink shadow-popover"
              >
                <p className="m-0 max-w-none flex-1 text-[15px] text-ink">{saveError}</p>
                <IconButton icon={XIcon} label="Dismiss" variant="ghost" size="sm" onClick={() => setSaveError("")} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        </div>
        <div
          style={accentStyle}
          ref={inspector}
          onScroll={event => {
            if (history.current && !editorMode) history.current.scroll = event.currentTarget.scrollTop;
          }}
          className={cn(
            "inspector variant1 flex-1 border-t-[3px] border-group min-w-0 min-[881px]:min-w-[var(--panel-size)] overflow-auto wrap-anywhere @container",
            folioTint,
            "bg-surface text-ink transition-[background-color] duration-300 motion-reduce:transition-none",
            "p-[clamp(18px,calc(var(--panel-size)*0.055),32px)]",
            "min-h-0",
          )}
        >
          <motion.div
            key={panelKey}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
          {panelBody}
          </motion.div>
        </div>
      </Split>
      <AttachmentLightbox
        slug={model.subject.slug}
        attachments={lightbox?.attachments ?? []}
        index={lightbox?.index ?? -1}
        onChangeIndex={(index) =>
          setLightbox((prev) => (prev ? { ...prev, index } : null))
        }
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
