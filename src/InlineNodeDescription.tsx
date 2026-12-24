import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type SyntheticEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { Markdown } from "./components/Markdown";
import { RichMarkdownEditor } from "./components/RichMarkdownEditor";
import { CheckIcon } from "./components/icons/check";
import { XIcon } from "./components/icons/x";
import { IconButton } from "./components/ui/IconButton";
import { shouldExitEditModeOnEscape } from "./engine/editorShortcuts";
import {
  canStartInlineEdit,
  expandButtonPosition,
  DESCRIPTION_WIDTH,
  fitDescriptionWidth,
  hasInlineDescription,
  shouldSaveInlineDescription,
} from "./engine/nodeExpansion";
import { cn } from "./lib/cn";
import { hasBlockingOverlay } from "./lib/overlays";
import { isMac } from "./lib/platform";
import { contrast } from "./NodeFace";
import type { Point } from "./schema";
import type { NodeStyle } from "./schema/appearance";

const saveShortcutTooltip = isMac ? "Save (Esc or ⌘↵)" : "Save (Esc or Ctrl+Enter)";

/** Where the text cursor is on screen, when it is inside a description editor. */
function caretRect(): DOMRect | undefined {
  const selection = window.getSelection();
  const node = selection?.focusNode;
  const element = node instanceof Element ? node : node?.parentElement;
  if (!selection || !node || !element?.closest(".ProseMirror")) return;
  const range = document.createRange();
  range.setStart(node, selection.focusOffset);
  const rect = range.getBoundingClientRect();
  // An empty line has no text to measure, so use the line itself.
  return rect.height ? rect : element.getBoundingClientRect();
}

/** How far below its node a description box can reach, in map units. */
export const DESCRIPTION_REACH = 4000;

/** Space around the text of a description box: its padding and border. */
const BOX_PADDING = { x: 30, y: 23 };

const stopCanvasEvent = (e: SyntheticEvent) => {
  e.stopPropagation();
};

export const NodeExpandButton = memo(function NodeExpandButton({
  id,
  name,
  shape,
  color,
  solid,
  expanded,
  small,
  tabIndex,
  onToggle,
  onHoverStart,
}: {
  id: string;
  name: string;
  shape: NodeStyle["shape"];
  color: string;
  solid: boolean;
  expanded: boolean;
  /** Too small to use at this zoom: leave the room to the name until the pointer is on the node. */
  small?: boolean;
  tabIndex: number;
  onToggle: (id: string) => void;
  onHoverStart?: () => void;
}) {
  const pos = expandButtonPosition(shape);
  const label = expanded
    ? `Collapse description for ${name}`
    : `Expand description for ${name}`;
  const ink = solid ? contrast(color) : "var(--ink)";
  const ringColor = solid ? ink : color;

  return (
    <g
      role="button"
      tabIndex={tabIndex}
      aria-label={label}
      aria-expanded={expanded}
      data-expand-toggle={id}
      transform={`translate(${pos.x} ${pos.y})`}
      className={cn(
        "group/expand cursor-pointer outline-none transition-opacity duration-[120ms] ease-fluid motion-reduce:transition-none",
        expanded
          ? "opacity-95"
          : small
            ? "opacity-0 group-hover/node:opacity-85 focus-visible:opacity-100 group-focus-visible/node:opacity-90"
            : "opacity-55 hover:opacity-100 focus-visible:opacity-100 group-hover/node:opacity-85 group-focus-visible/node:opacity-90",
      )}
      onPointerEnter={(e) => {
        e.stopPropagation();
        onHoverStart?.();
      }}
      onPointerDown={stopCanvasEvent}
      onMouseDown={stopCanvasEvent}
      onPointerUp={stopCanvasEvent}
      onDoubleClick={stopCanvasEvent}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(id);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onToggle(id);
        }
      }}
    >
      {/* Generous invisible hit area for effortless clicking at any zoom level */}
      <circle r={14} fill="transparent" />
      <circle
        r={8.5}
        fill={ringColor}
        fillOpacity={expanded ? (solid ? 0.22 : 0.26) : (solid ? 0.1 : 0.14)}
        stroke={ringColor}
        strokeOpacity={expanded ? 0.65 : 0.38}
        strokeWidth={1.25}
        className={cn(
          "transition-[fill-opacity,stroke-opacity,transform] duration-200 ease-fluid motion-reduce:transition-none",
          "group-hover/expand:scale-110 group-focus-visible/expand:scale-110",
        )}
      />
      <g
        style={{
          transform: expanded ? "rotate(45deg)" : "rotate(0deg)",
        }}
        className="transition-transform duration-200 ease-fluid motion-reduce:transition-none"
        fill="none"
        stroke={ink}
        strokeOpacity={expanded ? 0.95 : 0.8}
        strokeWidth={1.65}
        strokeLinecap="round"
      >
        <path d="M-3.5 0H3.5M0 -3.5V3.5" />
      </g>
    </g>
  );
});

export const InlineDescriptionCard = memo(function InlineDescriptionCard({
  id,
  name,
  definition,
  color,
  position,
  canEdit = false,
  startInEditor = false,
  onEditStart,
  onEmptyClose,
  onSaveDefinition,
  onHoverStart,
  onCaretMove,
}: {
  id: string;
  name: string;
  definition: string;
  color: string;
  position: Point;
  canEdit?: boolean;
  /** Open straight into the editor, for a node that has no description yet. */
  startInEditor?: boolean;
  onEditStart?: (id: string) => void;
  /** Editing ended and there is still no description to show. */
  onEmptyClose?: (id: string) => void;
  onSaveDefinition?: (
    id: string,
    definition: string,
  ) => Promise<{ ok: boolean; errors?: string[] }>;
  onHoverStart?: () => void;
  /** The text cursor moved while typing; the box never scrolls, so the map has to follow it. */
  onCaretMove?: (caret: DOMRect) => void;
}) {
  const [editing, setEditing] = useState(startInEditor);
  const [draft, setDraft] = useState(definition);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Measure the rendered text to size the box, again whenever the text or its font changes.
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [fitWidth, setFitWidth] = useState(DESCRIPTION_WIDTH.min);
  useLayoutEffect(() => {
    if (!content) return;
    const fit = () => {
      const width = content.style.width;
      setFitWidth(fitDescriptionWidth((boxWidth) => {
        content.style.width = `${boxWidth - BOX_PADDING.x}px`;
        return content.offsetHeight + BOX_PADDING.y;
      }));
      content.style.width = width;
    };
    fit();
    let settle = 0;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(settle);
      settle = window.setTimeout(fit, 200);
    });
    observer.observe(content);
    return () => {
      window.clearTimeout(settle);
      observer.disconnect();
    };
  }, [content, definition]);

  const startEdit = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      const isLinkTarget = e.target instanceof Element && !!e.target.closest("a");
      if (
        !canStartInlineEdit({
          canEdit: Boolean(canEdit && onSaveDefinition),
          isEditing: editing,
          isLinkTarget,
        })
      ) {
        return;
      }
      window.getSelection()?.removeAllRanges();
      setDraft(definition);
      setError("");
      setEditing(true);
      onEditStart?.(id);
    },
    [canEdit, onSaveDefinition, editing, definition, onEditStart, id],
  );

  const closeEditor = useCallback(() => {
    setError("");
    // With nothing to show, the whole card closes instead of switching to an empty view.
    if (hasInlineDescription({ definition })) setEditing(false);
    else onEmptyClose?.(id);
  }, [definition, onEmptyClose, id]);

  const handleCancel = useCallback(() => {
    if (!saving) closeEditor();
  }, [saving, closeEditor]);

  const handleSave = useCallback(async () => {
    if (saving || !onSaveDefinition) return;
    if (draft.trim() === definition.trim()) {
      closeEditor();
      return;
    }
    setSaving(true);
    setError("");
    const res = await onSaveDefinition(id, draft);
    setSaving(false);
    if (res.ok) {
      setEditing(false);
    } else {
      setError(res.errors?.join(" ") || "Could not save description.");
    }
  }, [saving, onSaveDefinition, draft, definition, id, closeEditor]);

  // Escape also saves after the cursor has left the box, such as after a click on the grid.
  // Listening on document runs before the map's own Escape, which would close the box unsaved.
  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;
  useEffect(() => {
    if (!editing) return;
    function onEscape(e: KeyboardEvent) {
      if (!shouldExitEditModeOnEscape(e, {
        disabled: false,
        hasBlockingOverlay: hasBlockingOverlay(e.target),
      })) return;
      e.preventDefault();
      void saveRef.current();
    }
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [editing]);

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (!editing) return;
      e.stopPropagation();
      if (shouldSaveInlineDescription(e.nativeEvent)) {
        e.preventDefault();
        void handleSave();
        return;
      }
      requestAnimationFrame(() => {
        const caret = caretRect();
        if (caret) onCaretMove?.(caret);
      });
    },
    [editing, handleSave, onCaretMove],
  );

  return (
    <g style={{ transform: `translate(${position.x}px, ${position.y}px)` }}>
      <foreignObject
        x={-400}
        y={38}
        width={800}
        height={DESCRIPTION_REACH}
        style={{ overflow: "visible", pointerEvents: "none" }}
      >
        <motion.div
          role="region"
          aria-label={`${name} description`}
          data-node-description={id}
          data-inline-editing={editing ? "true" : undefined}
          initial={{ opacity: 0, y: -6, scale: 0.96, width: DESCRIPTION_WIDTH.min }}
          animate={{ opacity: 1, y: 0, scale: 1, width: editing ? Math.max(380, fitWidth) : fitWidth }}
          exit={{ opacity: 0, y: -4, scale: 0.97, transition: { duration: 0.14 } }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          style={{ "--group-color": color, transformOrigin: "top center" } as CSSProperties}
          onPointerEnter={(e) => {
            e.stopPropagation();
            onHoverStart?.();
          }}
          onPointerDown={stopCanvasEvent}
          onPointerMove={stopCanvasEvent}
          onPointerUp={stopCanvasEvent}
          onPointerCancel={stopCanvasEvent}
          onMouseDown={stopCanvasEvent}
          onClick={stopCanvasEvent}
          onWheel={stopCanvasEvent}
          onDoubleClick={(e) => {
            e.stopPropagation();
            startEdit(e);
          }}
          onKeyDown={handleKeyDown}
          className={cn(
            "pointer-events-auto mx-auto cursor-auto select-text",
            "rounded-card border border-line border-t-2 border-t-group bg-surface",
            "font-sans text-[13px] leading-[1.55] text-ink shadow-popover",
            editing ? "p-2" : "px-3.5 py-2.5 [&_pre]:whitespace-pre-wrap",
          )}
        >
          <AnimatePresence mode="wait" initial={false}>
            {editing ? (
              <motion.div
                key="edit"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              >
                <RichMarkdownEditor
                  value={draft}
                  onChange={setDraft}
                  placeholder="Write a concise definition…"
                  rows={3}
                  disabled={saving}
                  ariaLabel={`${name} description`}
                  compact
                  autoFocus="end"
                  onSubmit={() => void handleSave()}
                  // The editor calls onCancel on Escape, which saves here; only the X button discards.
                  onCancel={() => void handleSave()}
                />
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  {error ? (
                    <span role="alert" className="min-w-0 truncate text-[11px] text-danger-soft">
                      {error}
                    </span>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-1">
                    <IconButton
                      icon={XIcon}
                      label="Cancel"
                      tooltip="Discard changes"
                      variant="ghost"
                      size="sm"
                      iconSize={14}
                      disabled={saving}
                      onMouseDown={stopCanvasEvent}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCancel();
                      }}
                    />
                    <IconButton
                      icon={CheckIcon}
                      label="Save description"
                      tooltip={saveShortcutTooltip}
                      variant="solid"
                      size="sm"
                      iconSize={14}
                      disabled={saving}
                      onMouseDown={stopCanvasEvent}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleSave();
                      }}
                    />
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="view"
                ref={setContent}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              >
                <Markdown
                  source={definition}
                  className="space-y-2 text-[13px] leading-[1.55]"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </foreignObject>
    </g>
  );
});
