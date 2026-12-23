import { Editor, type ChainedCommands } from "@tiptap/core";
import { AnimatePresence, motion, type Transition } from "motion/react";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  DEFAULT_DEFINITION_FONT_SIZE,
  useDefinitionFontSize,
} from "../engine/definitionFontSize";
import { cn } from "../lib/cn";
import { sanitizeMarkdownUrl } from "../lib/markdown";
import {
  parseRichMarkdown,
  richMarkdownExtensions,
  serializeRichMarkdown,
} from "../lib/richMarkdown";
import { AArrowDownIcon } from "./icons/a-arrow-down";
import { AArrowUpIcon } from "./icons/a-arrow-up";
import { BoldIcon } from "./icons/bold";
import { CheckIcon } from "./icons/check";
import { CodeIcon } from "./icons/code";
import { HeadingIcon } from "./icons/heading";
import { ItalicIcon } from "./icons/italic";
import { LinkIcon } from "./icons/link";
import { ListIcon } from "./icons/list";
import { ListOrderedIcon } from "./icons/list-ordered";
import { RedoIcon } from "./icons/redo";
import { SquareCodeIcon } from "./icons/square-code";
import { StrikethroughIcon } from "./icons/strikethrough";
import { TextQuoteIcon } from "./icons/text-quote";
import { TrashIcon } from "./icons/trash";
import type { AnimatedIcon } from "./icons/types";
import { UnderlineIcon } from "./icons/underline";
import { UndoIcon } from "./icons/undo";
import { XIcon } from "./icons/x";
import { IconButton } from "./ui/IconButton";
import { Tooltip } from "./ui/Tooltip";

export interface RichMarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  tourTarget?: boolean;
  compact?: boolean;
  autoFocus?: boolean | "start" | "end";
  onSubmit?: () => void;
  onCancel?: () => void;
  className?: string;
}

type FormatKey = "Mod" | "Shift" | "Alt" | string;

interface ToolbarItem {
  id: string;
  label: string;
  icon: AnimatedIcon;
  keys: FormatKey[];
  /** Returns whether this format is active at the current selection (omit for non-toggle actions). */
  isActive?: (editor: Editor) => boolean;
  /** Returns whether this action can run right now. */
  canRun?: (editor: Editor) => boolean;
  /** Runs the command on the editor. */
  run: (editor: Editor) => void;
}

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

function formatShortcut(keys: FormatKey[]): string {
  if (isMac) {
    return keys
      .map((k) => ({ Mod: "⌘", Shift: "⇧", Alt: "⌥" })[k] ?? k)
      .join("");
  }
  const mods = keys.filter((k) => k === "Mod").map(() => "Ctrl");
  const rest = keys.filter((k) => k !== "Mod");
  return [...mods, ...rest].join("+");
}

function formatAriaShortcut(keys: FormatKey[]): string {
  return keys
    .map((k) => (k === "Mod" ? (isMac ? "Meta" : "Control") : k))
    .join("+");
}

function chainFocus(editor: Editor): ChainedCommands {
  return editor.chain().focus();
}

const barTransition: Transition = { duration: 0.18, ease: [0.22, 1, 0.36, 1] };

/**
 * Live WYSIWYG Markdown editor backed by TipTap + `@tiptap/markdown`.
 * Renders formatted Markdown directly while editing, exposes an icon-only
 * formatting toolbar with active state indicators, and persists clean
 * standard Markdown strings.
 */
export function RichMarkdownEditor({
  value,
  onChange,
  placeholder = "",
  rows = 4,
  disabled = false,
  ariaLabel,
  ariaLabelledBy,
  tourTarget = false,
  compact = false,
  autoFocus = false,
  onSubmit,
  onCancel,
  className,
}: RichMarkdownEditorProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSubmitRef = useRef(onSubmit);
  onSubmitRef.current = onSubmit;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  const lastEmittedRef = useRef<string>(value);
  const [, setTick] = useState(0);

  // Custom inline link editor state (avoids browser prompt()).
  const [linkOpen, setLinkOpen] = useState(false);
  const linkOpenRef = useRef(linkOpen);
  linkOpenRef.current = linkOpen;
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState("");
  const linkInputRef = useRef<HTMLInputElement | null>(null);

  // Roving tabindex for toolbar accessibility.
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [focusedToolbarId, setFocusedToolbarId] = useState<string>("bold");

  const {
    fontSize,
    decrease: decreaseFontSize,
    increase: increaseFontSize,
    reset: resetFontSize,
    canDecrease: canDecreaseFontSize,
    canIncrease: canIncreaseFontSize,
    isDefault: isDefaultFontSize,
  } = useDefinitionFontSize();

  const openLinkEditor = useCallback(() => {
    const editor = editorRef.current;
    if (!editor || disabled) return;
    const currentHref = editor.getAttributes("link").href;
    setLinkUrl(typeof currentHref === "string" ? currentHref : "");
    setLinkError("");
    setLinkOpen(true);
    requestAnimationFrame(() => {
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
    });
  }, [disabled]);

  const openLinkEditorRef = useRef(openLinkEditor);
  openLinkEditorRef.current = openLinkEditor;

  const closeLinkEditor = useCallback((refocus = true) => {
    setLinkOpen(false);
    setLinkError("");
    if (refocus) {
      requestAnimationFrame(() => editorRef.current?.commands.focus());
    }
  }, []);

  const closeLinkEditorRef = useRef(closeLinkEditor);
  closeLinkEditorRef.current = closeLinkEditor;

  const applyLink = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      if (editor.isActive("link")) {
        chainFocus(editor).extendMarkRange("link").unsetLink().run();
      }
      closeLinkEditor(true);
      return;
    }

    const withProtocol = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const safe = sanitizeMarkdownUrl(withProtocol);
    if (!safe) {
      setLinkError("Enter a valid http(s) or mailto link.");
      linkInputRef.current?.focus();
      return;
    }

    if (editor.state.selection.empty && !editor.isActive("link")) {
      chainFocus(editor)
        .insertContent({
          type: "text",
          text: trimmed,
          marks: [{ type: "link", attrs: { href: safe } }],
        })
        .run();
    } else {
      chainFocus(editor).extendMarkRange("link").setLink({ href: safe }).run();
    }
    closeLinkEditor(true);
  }, [linkUrl, closeLinkEditor]);

  const removeLink = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    chainFocus(editor).extendMarkRange("link").unsetLink().run();
    closeLinkEditor(true);
  }, [closeLinkEditor]);

  const syncDomAttributes = useCallback(
    (editor: Editor, serialized: string) => {
      const dom = editor.view.dom;
      dom.dataset.empty = String(!serialized.trim());
      dom.dataset.placeholder = placeholder;
      if (ariaLabel) dom.setAttribute("aria-label", ariaLabel);
      else dom.removeAttribute("aria-label");
      if (ariaLabelledBy) dom.setAttribute("aria-labelledby", ariaLabelledBy);
      else dom.removeAttribute("aria-labelledby");
      dom.setAttribute("aria-multiline", "true");
      dom.setAttribute("role", "textbox");
      dom.setAttribute("aria-disabled", String(disabled));
    },
    [placeholder, ariaLabel, ariaLabelledBy, disabled],
  );

  // Mount TipTap editor once per component instance.
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const initialValue = lastEmittedRef.current;
    const editor = new Editor({
      element: mount,
      extensions: richMarkdownExtensions,
      injectCSS: false,
      editable: !disabled,
      content: parseRichMarkdown(initialValue),
      editorProps: {
        attributes: {
          class: "rich-markdown-prose",
        },
        handleKeyDown: (_view, event) => {
          if (
            event.key === "Escape" &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey &&
            !event.isComposing &&
            !event.repeat
          ) {
            if (linkOpenRef.current) {
              event.preventDefault();
              event.stopPropagation();
              closeLinkEditorRef.current(true);
              return true;
            }
            if (onCancelRef.current) {
              event.preventDefault();
              event.stopPropagation();
              onCancelRef.current();
              return true;
            }
          }
          if (
            (event.metaKey || event.ctrlKey) &&
            !event.altKey &&
            !event.shiftKey &&
            event.key === "Enter" &&
            onSubmitRef.current
          ) {
            event.preventDefault();
            onSubmitRef.current();
            return true;
          }
          if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
            event.preventDefault();
            openLinkEditorRef.current();
            return true;
          }
          if (
            (event.metaKey || event.ctrlKey) &&
            !event.altKey &&
            !event.shiftKey &&
            event.key.toLowerCase() === "u"
          ) {
            // Prevent browser View Source even if underline cannot toggle (e.g. in a code block).
            event.preventDefault();
            return false;
          }
          return false;
        },
        clipboardTextSerializer: (slice, view) => {
          const { $from, $to } = view.state.selection;
          if ($from.parent.type.spec.code && $from.sameParent($to)) {
            return slice.content.textBetween(0, slice.content.size, "\n");
          }
          return serializeRichMarkdown({
            type: "doc",
            content: (slice.content.toJSON() as { type: string }[]) || [],
          });
        },
      },
      onUpdate: ({ editor: current }) => {
        const next = serializeRichMarkdown(current.getJSON());
        lastEmittedRef.current = next;
        current.view.dom.dataset.empty = String(!next.trim());
        onChangeRef.current(next);
      },
      onTransaction: () => {
        setTick((t) => t + 1);
      },
    });

    editorRef.current = editor;
    syncDomAttributes(editor, initialValue);
    setTick((t) => t + 1);

    let focusRaf = 0;
    if (autoFocus && !disabled) {
      focusRaf = requestAnimationFrame(() => {
        if (!editor.isDestroyed) {
          editor.commands.focus(autoFocus === true ? "end" : autoFocus);
        }
      });
    }

    return () => {
      if (focusRaf) cancelAnimationFrame(focusRaf);
      editor.destroy();
      editorRef.current = null;
    };
    // Mount once; prop updates are synced by the dedicated effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external `value` changes (e.g. switching back from raw Markdown mode).
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;
    editor.commands.setContent(parseRichMarkdown(value), { emitUpdate: false });
    editor.view.dom.dataset.empty = String(!value.trim());
    setTick((t) => t + 1);
  }, [value]);

  // Sync editable, placeholder, and aria attributes.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editor.isEditable === disabled) {
      editor.setEditable(!disabled, false);
    }
    syncDomAttributes(editor, lastEmittedRef.current);
    setTick((t) => t + 1);
  }, [disabled, syncDomAttributes]);

  const toolbarGroups = useMemo<ToolbarItem[][]>(
    () => [
      [
        {
          id: "undo",
          label: "Undo",
          icon: UndoIcon,
          keys: ["Mod", "Z"],
          canRun: (ed) => ed.can().undo(),
          run: (ed) => {
            chainFocus(ed).undo().run();
          },
        },
        {
          id: "redo",
          label: "Redo",
          icon: RedoIcon,
          keys: ["Shift", "Mod", "Z"],
          canRun: (ed) => ed.can().redo(),
          run: (ed) => {
            chainFocus(ed).redo().run();
          },
        },
      ],
      [
        {
          id: "bold",
          label: "Bold",
          icon: BoldIcon,
          keys: ["Mod", "B"],
          isActive: (ed) => ed.isActive("bold"),
          canRun: (ed) => ed.can().toggleBold(),
          run: (ed) => {
            chainFocus(ed).toggleBold().run();
          },
        },
        {
          id: "italic",
          label: "Italic",
          icon: ItalicIcon,
          keys: ["Mod", "I"],
          isActive: (ed) => ed.isActive("italic"),
          canRun: (ed) => ed.can().toggleItalic(),
          run: (ed) => {
            chainFocus(ed).toggleItalic().run();
          },
        },
        {
          id: "underline",
          label: "Underline",
          icon: UnderlineIcon,
          keys: ["Mod", "U"],
          isActive: (ed) => ed.isActive("underline"),
          canRun: (ed) => ed.can().toggleUnderline(),
          run: (ed) => {
            chainFocus(ed).toggleUnderline().run();
          },
        },
        {
          id: "strike",
          label: "Strikethrough",
          icon: StrikethroughIcon,
          keys: ["Shift", "Mod", "X"],
          isActive: (ed) => ed.isActive("strike"),
          canRun: (ed) => ed.can().toggleStrike(),
          run: (ed) => {
            chainFocus(ed).toggleStrike().run();
          },
        },
        {
          id: "code",
          label: "Inline code",
          icon: CodeIcon,
          keys: ["Mod", "E"],
          isActive: (ed) => ed.isActive("code"),
          canRun: (ed) => ed.can().toggleCode(),
          run: (ed) => {
            chainFocus(ed).toggleCode().run();
          },
        },
        {
          id: "link",
          label: "Link",
          icon: LinkIcon,
          keys: ["Mod", "K"],
          isActive: (ed) => ed.isActive("link"),
          canRun: (ed) => ed.isEditable && !ed.isActive("codeBlock"),
          run: () => {
            if (linkOpen) closeLinkEditor(true);
            else openLinkEditor();
          },
        },
      ],
      [
        {
          id: "heading",
          label: "Heading",
          icon: HeadingIcon,
          keys: ["Alt", "Mod", "2"],
          isActive: (ed) => ed.isActive("heading"),
          canRun: (ed) => ed.can().toggleHeading({ level: 2 }),
          run: (ed) => {
            if (ed.isActive("heading")) {
              chainFocus(ed).setParagraph().run();
            } else {
              chainFocus(ed).toggleHeading({ level: 2 }).run();
            }
          },
        },
        {
          id: "bulletList",
          label: "Bullet list",
          icon: ListIcon,
          keys: ["Shift", "Mod", "8"],
          isActive: (ed) => ed.isActive("bulletList"),
          canRun: (ed) => ed.can().toggleBulletList(),
          run: (ed) => {
            chainFocus(ed).toggleBulletList().run();
          },
        },
        {
          id: "orderedList",
          label: "Numbered list",
          icon: ListOrderedIcon,
          keys: ["Shift", "Mod", "7"],
          isActive: (ed) => ed.isActive("orderedList"),
          canRun: (ed) => ed.can().toggleOrderedList(),
          run: (ed) => {
            chainFocus(ed).toggleOrderedList().run();
          },
        },
        {
          id: "blockquote",
          label: "Blockquote",
          icon: TextQuoteIcon,
          keys: ["Shift", "Mod", "9"],
          isActive: (ed) => ed.isActive("blockquote"),
          canRun: (ed) => ed.can().toggleBlockquote(),
          run: (ed) => {
            chainFocus(ed).toggleBlockquote().run();
          },
        },
        {
          id: "codeBlock",
          label: "Code block",
          icon: SquareCodeIcon,
          keys: ["Alt", "Mod", "C"],
          isActive: (ed) => ed.isActive("codeBlock"),
          canRun: (ed) => ed.can().toggleCodeBlock(),
          run: (ed) => {
            chainFocus(ed).toggleCodeBlock().run();
          },
        },
      ],
    ],
    [linkOpen, openLinkEditor, closeLinkEditor],
  );

  const handleToolbarKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const container = toolbarRef.current;
    if (!container) return;
    const enabled = Array.from(
      container.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
    );
    const current = document.activeElement as HTMLButtonElement | null;
    const at = current ? enabled.indexOf(current) : -1;
    if (at < 0) return;

    const nextIndex = {
      ArrowRight: (at + 1) % enabled.length,
      ArrowLeft: (at - 1 + enabled.length) % enabled.length,
      Home: 0,
      End: enabled.length - 1,
    }[e.key];
    if (nextIndex === undefined) return;

    e.preventDefault();
    const target = enabled[nextIndex]!;
    const id = target.dataset.formatId;
    if (id) setFocusedToolbarId(id);
    target.focus();
  };

  const editor = editorRef.current;
  const minHeightPx = compact ? Math.max(68, rows * 20 + 12) : Math.max(88, rows * 24 + 16);

  // Pick a valid roving tabIndex target among currently enabled items.
  const allItems = toolbarGroups.flat();
  const isItemEnabled = (item: ToolbarItem) =>
    !disabled && !!editor && (item.canRun ? item.canRun(editor) : true);
  const fontSizeTabIds: { id: string; enabled: boolean }[] = [
    { id: "fontSizeDown", enabled: canDecreaseFontSize },
    { id: "fontSizeReset", enabled: !isDefaultFontSize },
    { id: "fontSizeUp", enabled: canIncreaseFontSize },
  ];
  const allTabStops = [
    ...allItems.map((item) => ({ id: item.id, enabled: isItemEnabled(item) })),
    ...fontSizeTabIds,
  ];
  const activeTabStopId =
    allTabStops.find((item) => item.id === focusedToolbarId && item.enabled)?.id ??
    allTabStops.find((item) => item.enabled)?.id ??
    "bold";

  return (
    <div
      {...(tourTarget ? { "data-tour-editor-definition": "" } : {})}
      className={cn(
        "overflow-hidden rounded-lg border border-line bg-canvas transition-colors",
        "focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accent/20",
        disabled && "opacity-65",
        className,
      )}
    >
      {/* Formatting toolbar */}
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="Formatting"
        onKeyDown={handleToolbarKeyDown}
        className={cn(
          "flex flex-wrap items-center border-b border-line/70 bg-surface/55",
          compact ? "gap-x-px gap-y-0.5 px-1 py-0.5" : "gap-0.5 px-1.5 py-1",
        )}
      >
        {toolbarGroups.map((group, groupIndex) => (
          <Fragment key={groupIndex}>
            {groupIndex > 0 && (
              <span
                role="separator"
                aria-orientation="vertical"
                className={cn("mx-0.5 w-px shrink-0 bg-line/80", compact ? "h-3.5" : "h-4")}
              />
            )}
            {group.map((item) => {
              const enabled = isItemEnabled(item);
              const active = !!editor && item.isActive ? item.isActive(editor) : undefined;
              return (
                <IconButton
                  key={item.id}
                  data-format-id={item.id}
                  icon={item.icon}
                  label={item.label}
                  tooltip={`${item.label} (${formatShortcut(item.keys)})`}
                  aria-keyshortcuts={formatAriaShortcut(item.keys)}
                  variant="ghost"
                  size="sm"
                  pressed={active}
                  disabled={!enabled}
                  tabIndex={item.id === activeTabStopId ? 0 : -1}
                  iconSize={compact ? 13 : 14}
                  className={cn(
                    compact ? "size-6 rounded" : "size-7 rounded-md",
                    active && "bg-accent/18 text-accent ring-1 ring-accent/35 ring-inset",
                  )}
                  onMouseDown={(e) => {
                    // Preserve editor focus and text selection while clicking formatting buttons.
                    e.preventDefault();
                  }}
                  onClick={() => {
                    if (editor && enabled) item.run(editor);
                  }}
                />
              );
            })}
          </Fragment>
        ))}

        {/* Definition font-size adjuster (shared with the reading view) */}
        <div
          role="group"
          aria-label="Definition text size"
          className="ml-auto flex shrink-0 items-center gap-0.5 pl-1"
        >
          <span
            role="separator"
            aria-orientation="vertical"
            className={cn("mr-0.5 w-px shrink-0 bg-line/80", compact ? "h-3.5" : "h-4")}
          />
          <IconButton
            data-format-id="fontSizeDown"
            icon={AArrowDownIcon}
            label="Decrease definition text size"
            tooltip={`Smaller text (${fontSize}px)`}
            variant="ghost"
            size="sm"
            disabled={!canDecreaseFontSize}
            tabIndex={activeTabStopId === "fontSizeDown" ? 0 : -1}
            iconSize={compact ? 14 : 15}
            className={compact ? "size-6 rounded" : "size-7 rounded-md"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={decreaseFontSize}
          />
          <Tooltip
            content={
              isDefaultFontSize
                ? `Text size: ${fontSize}px`
                : `Reset text size (${DEFAULT_DEFINITION_FONT_SIZE}px)`
            }
          >
            <button
              type="button"
              data-format-id="fontSizeReset"
              aria-label={
                isDefaultFontSize
                  ? `Definition text size ${fontSize} pixels`
                  : `Reset definition text size to ${DEFAULT_DEFINITION_FONT_SIZE} pixels`
              }
              disabled={isDefaultFontSize}
              tabIndex={activeTabStopId === "fontSizeReset" ? 0 : -1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={resetFontSize}
              className={cn(
                "inline-flex min-w-[26px] items-center justify-center px-1 font-mono text-[11px] tabular-nums transition select-none",
                compact ? "h-6 rounded" : "h-7 rounded-md",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                isDefaultFontSize
                  ? "cursor-default text-muted/75"
                  : "cursor-pointer text-accent hover:bg-accent/10 active:scale-92",
              )}
            >
              {fontSize}
            </button>
          </Tooltip>
          <IconButton
            data-format-id="fontSizeUp"
            icon={AArrowUpIcon}
            label="Increase definition text size"
            tooltip={`Larger text (${fontSize}px)`}
            variant="ghost"
            size="sm"
            disabled={!canIncreaseFontSize}
            tabIndex={activeTabStopId === "fontSizeUp" ? 0 : -1}
            iconSize={compact ? 14 : 15}
            className={compact ? "size-6 rounded" : "size-7 rounded-md"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={increaseFontSize}
          />
        </div>
      </div>

      {/* Custom inline link editor bar */}
      <AnimatePresence initial={false}>
        {linkOpen && (
          <motion.div
            key="link-bar"
            initial={{ height: 0, opacity: 0, overflow: "hidden" }}
            animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
            exit={{ height: 0, opacity: 0, overflow: "hidden" }}
            transition={barTransition}
            className="border-b border-line/70 bg-surface/75"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                closeLinkEditor(true);
              }
            }}
          >
            <div className="flex flex-col gap-1 px-2 py-1.5">
              <div className="flex items-center gap-1">
                <input
                  ref={linkInputRef}
                  type="url"
                  value={linkUrl}
                  onChange={(e) => {
                    setLinkUrl(e.target.value);
                    if (linkError) setLinkError("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      applyLink();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      closeLinkEditor(true);
                    }
                  }}
                  placeholder="https://…"
                  aria-label="Link URL"
                  className={cn(
                    "min-w-0 flex-1 rounded-md border border-line bg-canvas px-2 py-1 font-sans text-xs text-ink outline-none transition placeholder:text-muted",
                    "focus:border-accent/60 focus:ring-1 focus:ring-accent/30",
                    linkError && "border-danger-soft",
                  )}
                />
                <IconButton
                  icon={CheckIcon}
                  label="Apply link"
                  variant="ghost"
                  size="sm"
                  iconSize={14}
                  className="size-7 rounded-md text-accent"
                  onClick={applyLink}
                />
                {editor?.isActive("link") && (
                  <IconButton
                    icon={TrashIcon}
                    label="Remove link"
                    variant="ghost"
                    size="sm"
                    iconSize={14}
                    className="size-7 rounded-md text-danger-soft hover:bg-danger-soft/10 hover:text-danger-soft"
                    onClick={removeLink}
                  />
                )}
                <IconButton
                  icon={XIcon}
                  label="Cancel"
                  variant="ghost"
                  size="sm"
                  iconSize={14}
                  className="size-7 rounded-md"
                  onClick={() => closeLinkEditor(true)}
                />
              </div>
              {linkError && (
                <p className="m-0 text-[11px] text-danger-soft" role="alert">
                  {linkError}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live editable Markdown surface */}
      <div
        ref={mountRef}
        style={{ minHeight: `${minHeightPx}px` }}
        className={cn(
          "overflow-y-auto",
          compact ? "max-h-[200px] px-2.5 py-2" : "max-h-[42vh] px-3 py-2.5",
        )}
        onClick={(e) => {
          // Clicking empty space below short text focuses the editor at the end.
          if (e.target === mountRef.current && editorRef.current && !disabled) {
            editorRef.current.commands.focus("end");
          }
        }}
      />
    </div>
  );
}
