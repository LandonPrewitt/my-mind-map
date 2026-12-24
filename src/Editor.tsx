import type { LibraryNode } from "./engine/sharedNodes";
import { NodeNameInput } from "./NodeNameInput";
import type { NodePreview } from "./engine/nodePreview";
import type { NodeMeaning } from "./schema";
import { AnimatePresence, motion, type Transition } from "motion/react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  classifyAutoSaveDelay,
  createAutoSaveScheduler,
  normalizeConceptDraft,
  normalizeGroupDraft,
  serializeEntityDraft,
  validateAutoSaveDraft,
  type AutoSaveSaveResult,
  type AutoSaveScheduler,
  type AutoSaveStatus,
  type DraftValidation,
  type NormalizedEntityDraft,
} from "./engine/autoSave";
import { shouldExitEditModeOnEscape } from "./engine/editorShortcuts";
import { hasBlockingOverlay } from "./lib/overlays";
import { parseParentTags } from "./engine/tagLookup";
import { ParentTagsInput } from "./ParentTagsInput";
import type { ConceptView, GraphEntity, GraphModel, TaxonomyTree } from "./engine/graphModel";
import type { ConceptDraft, GroupDraft, RelationshipDraft } from "./engine/mutations";
import { toSlug, type Direction, type Relationship } from "./schema";
import type { CreateGraphInput } from "./storage/api";
import {
  AttachmentsEditor,
  LinksEditor,
  useAttachmentsDraft,
  useLinksDraft,
} from "./MediaControls";
import { VisualsEditor } from "./visuals/VisualsEditor";
import { cn } from "./lib/cn";
import { RichMarkdownEditor } from "./components/RichMarkdownEditor";
import { Button } from "./components/ui/Button";
import { useConfirm } from "./components/ui/ConfirmDialog";
import { Dialog } from "./components/ui/Dialog";
import { Disclosure } from "./components/ui/Disclosure";
import { IconButton } from "./components/ui/IconButton";
import { Select, type SelectItems } from "./components/ui/Select";
import { Tooltip } from "./components/ui/Tooltip";
import type { AnimatedIcon, AnimatedIconHandle } from "./components/icons/types";
import { ArrowRightIcon } from "./components/icons/arrow-right";
import { CheckIcon } from "./components/icons/check";
import { ChevronsLeftRightIcon } from "./components/icons/chevrons-left-right";
import { CircleHelpIcon } from "./components/icons/circle-help";
import { CodeIcon } from "./components/icons/code";
import { FilePenLineIcon } from "./components/icons/file-pen-line";
import { FolderPlusIcon } from "./components/icons/folder-plus";
import { Link2Icon } from "./components/icons/link-2";
import { PlusIcon } from "./components/icons/plus";
import { SquarePenIcon } from "./components/icons/square-pen";
import { TrashIcon } from "./components/icons/trash";
import { XIcon } from "./components/icons/x";

type EditorAction = () => Promise<{ ok: boolean; errors?: string[] } | undefined>;

/* ------------------------------------------------------------------------- */
/* Shared building blocks                                                     */
/* ------------------------------------------------------------------------- */

const fluid: Transition = { duration: 0.24, ease: [0.22, 1, 0.36, 1] };

/** Classes shared by every text input and textarea in the editor forms. */
const fieldClass = cn(
  "m-0 block w-full min-w-0 cursor-text rounded-lg border border-line bg-canvas px-2.5 py-2",
  "font-sans text-sm leading-[1.45] text-ink transition placeholder:text-muted",
  "focus-visible:border-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
  "aria-[invalid=true]:border-danger-soft",
);
const textareaClass = cn(fieldClass, "resize-y");
/** Select triggers sized to line up with the text inputs. */
const selectClass = "h-[38px] w-full rounded-lg bg-canvas font-normal";

/**
 * The animated form that replaces the inspector content in edit mode. Pass `onEscape` only
 * when closing saves the edits; forms that need an explicit save would lose typed text.
 */
function EditorForm({
  onSubmit,
  onPaste,
  onEscape,
  inert,
  children,
}: {
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onPaste?: (e: ClipboardEvent<HTMLFormElement>) => void;
  onEscape?: () => void;
  inert?: boolean;
  children: ReactNode;
}) {
  const hasEscape = Boolean(onEscape);
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!hasEscape) return;
    function onKeyDown(e: KeyboardEvent) {
      if (
        !shouldExitEditModeOnEscape(e, {
          disabled: Boolean(inert),
          hasBlockingOverlay: hasBlockingOverlay(e.target),
        })
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onEscapeRef.current?.();
    }
    // Listen on document (after React's root bubble handlers, before Graph's window handlers)
    // so inner popovers/comboboxes/link bars consume Escape first, while canvas Escape listeners
    // do not also run on the same keypress.
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [hasEscape, inert]);

  return (
    <motion.form
      noValidate
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={fluid}
      className="flex flex-col gap-3 font-sans text-sm leading-[1.45]"
      onSubmit={onSubmit}
      onPaste={onPaste}
      // A corrected field drops its error outline as soon as it is edited.
      onInput={(e) => (e.target as HTMLElement).removeAttribute("aria-invalid")}
      inert={inert}
    >
      {children}
    </motion.form>
  );
}

/** Top strip of a form: its title, a close button. */
function FormHeader({
  heading,
  onCancel,
  cancelLabel = "Cancel",
  cancelDisabled,
}: {
  heading: ReactNode;
  onCancel: () => void;
  cancelLabel?: string;
  cancelDisabled?: boolean;
}) {
  return (
    <div className="flex min-h-[25px] items-center justify-between gap-2.5 border-y border-accent py-1">
      <span className="min-w-0 truncate font-sans text-[11px] leading-[1.3] font-semibold tracking-[0.09em] text-accent uppercase">
        {heading}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          icon={XIcon}
          label={cancelLabel}
          variant="ghost"
          size="sm"
          disabled={cancelDisabled}
          onClick={onCancel}
        />
      </div>
    </div>
  );
}

/** Small "12/20" counter shown while a text is shorter than its minimum. */
function Counter({ count, min, optional }: { count: number; min: number; optional?: boolean }) {
  const show = count < min && (!optional || count > 0);
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.span
          key="count"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fluid}
          className="font-mono text-[11px] font-normal tabular-nums"
          aria-hidden="true"
        >
          {count}/{min}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** A labelled form field. The label text is what validation messages name. */
function Field({
  label,
  children,
  extra,
  as = "label",
  labelId,
}: {
  label: string;
  children: ReactNode;
  /** Shown at the end of the label row, e.g. a Counter. */
  extra?: ReactNode;
  /** "div" for controls that are not labelable elements (button groups). */
  as?: "label" | "div";
  labelId?: string;
}) {
  const Tag = as;
  return (
    <Tag className="flex min-w-0 flex-col gap-[5px]">
      <span className="flex items-baseline justify-between gap-2 text-xs font-semibold text-muted">
        <span id={labelId} data-field-label>
          {label}
        </span>
        {extra}
      </span>
      {children}
    </Tag>
  );
}

/** A live rich-text Markdown editor with an optional raw-Markdown source toggle. */
function MarkdownField({
  label,
  value,
  onChange,
  onCancel,
  placeholder,
  rows = 4,
  extra,
  tourTarget,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onCancel?: () => void;
  placeholder: string;
  rows?: number;
  extra?: ReactNode;
  tourTarget?: boolean;
}) {
  const [sourceMode, setSourceMode] = useState(false);
  const labelId = useId();

  return (
    <Field
      as="div"
      label={label}
      labelId={labelId}
      extra={
        <div className="flex items-center gap-1.5">
          {extra}
          <IconButton
            icon={sourceMode ? SquarePenIcon : CodeIcon}
            label={sourceMode ? "Rich Markdown editor" : "Raw Markdown source"}
            pressed={sourceMode}
            variant="ghost"
            size="sm"
            className="size-6"
            iconSize={14}
            onClick={() => setSourceMode((m) => !m)}
          />
        </div>
      }
    >
      <AnimatePresence mode="wait" initial={false}>
        {sourceMode ? (
          <motion.div
            key="source"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            <textarea
              className={cn(textareaClass, "font-mono text-xs leading-relaxed")}
              rows={rows}
              aria-labelledby={labelId}
              value={value}
              {...(tourTarget ? { "data-tour-editor-definition": "" } : {})}
              onChange={(e) => onChange(e.target.value)}
              placeholder={placeholder}
            />
          </motion.div>
        ) : (
          <motion.div
            key="rich"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            <RichMarkdownEditor
              value={value}
              onChange={onChange}
              onCancel={onCancel}
              placeholder={placeholder}
              rows={rows}
              ariaLabelledBy={labelId}
              tourTarget={tourTarget}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </Field>
  );
}

/** A titled group of fields with a border. */
function FieldGroup({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 rounded-card border border-line px-3 pt-1.5 pb-3">
      <legend className="px-1.5 text-xs font-semibold text-accent">{legend}</legend>
      {children}
    </fieldset>
  );
}

/** Two fields side by side. */
function TwoCol({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2.5">{children}</div>;
}

/**
 * Smoothly expands or collapses its content. The negative margin cancels the
 * parent's gap while collapsed so nothing jumps when it finishes.
 */
function Reveal({ show, children, className }: { show: boolean; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key="reveal"
          initial={{ height: 0, opacity: 0, overflow: "hidden" }}
          animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
          exit={{ height: 0, opacity: 0, overflow: "hidden" }}
          transition={fluid}
          className="-mt-3"
        >
          <div className={cn("pt-3", className)}>{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Animated list of validation or save errors. */
function ErrorList({ errors }: { errors: string[] }) {
  return (
    <Reveal show={errors.length > 0}>
      <ul
        role="alert"
        className="m-0 flex list-none flex-col gap-1 rounded-lg border border-danger-soft bg-danger-soft/10 px-3 py-[9px] text-[13px] text-ink"
      >
        {errors.map((err, i) => (
          <li key={i}>{err}</li>
        ))}
      </ul>
    </Reveal>
  );
}

/** Row holding the submit button and secondary actions at the bottom of a form. */
function FormActions({ children }: { children: ReactNode }) {
  return <div className="mt-1.5 flex items-center justify-between gap-2.5">{children}</div>;
}

type SegmentOption<T extends string> = {
  value: T;
  label: string;
  /** With an icon the segment shows only the icon; `label` becomes its tooltip. */
  icon?: AnimatedIcon;
};

/** One segment: animates its icon on hover/focus like IconButton does. */
function Segment<T extends string>({
  option,
  active,
  groupId,
  onPick,
  disabled,
}: {
  option: SegmentOption<T>;
  active: boolean;
  groupId: string;
  onPick: () => void;
  disabled?: boolean;
}) {
  const iconRef = useRef<AnimatedIconHandle>(null);
  const Icon = option.icon;
  const button = (
    <button
      type="button"
      aria-pressed={active}
      aria-label={Icon ? option.label : undefined}
      disabled={disabled}
      onClick={onPick}
      onPointerEnter={(e) => e.pointerType !== "touch" && iconRef.current?.startAnimation()}
      onPointerLeave={() => iconRef.current?.stopAnimation()}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && iconRef.current?.startAnimation()}
      onBlur={() => iconRef.current?.stopAnimation()}
      className={cn(
        "relative m-0 flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg px-2 text-sm transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "disabled:cursor-not-allowed disabled:opacity-45",
        active ? "text-accent hover:bg-transparent" : "text-muted hover:bg-accent/7 hover:text-accent",
      )}
    >
      {active && (
        <motion.span
          layoutId={groupId}
          transition={fluid}
          className="absolute inset-0 rounded-lg bg-surface shadow-raised"
          aria-hidden="true"
        />
      )}
      <span className="relative flex items-center">
        {Icon ? <Icon ref={iconRef} size={17} aria-hidden="true" /> : option.label}
      </span>
    </button>
  );
  return Icon ? (
    <Tooltip content={option.label} describe={false}>
      {button}
    </Tooltip>
  ) : (
    button
  );
}

/** Segmented single choice (replaces radio buttons) with a sliding highlight. */
function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  labelledBy,
  disabled,
}: {
  value: T | null;
  onChange: (value: T) => void;
  options: SegmentOption<T>[];
  label?: string;
  labelledBy?: string;
  disabled?: boolean;
}) {
  const groupId = useId();
  return (
    <div
      role="group"
      aria-label={label}
      aria-labelledby={labelledBy}
      className="flex gap-1 rounded-xl border border-line bg-canvas p-1"
    >
      {options.map((option) => (
        <Segment
          key={option.value}
          option={option}
          active={option.value === value}
          groupId={groupId}
          disabled={disabled}
          onPick={() => onChange(option.value)}
        />
      ))}
    </div>
  );
}

/**
 * Checks the form's fields with the browser's constraint rules (required,
 * minLength, type="url") but reports problems in the app's own error list
 * instead of the browser's validation bubbles. Marks and focuses bad fields.
 */
function validationErrors(form: HTMLFormElement): string[] {
  const errors: string[] = [];
  let first: HTMLElement | null = null;
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) continue;
    const v = el.validity;
    if (v.valid) {
      el.removeAttribute("aria-invalid");
      continue;
    }
    el.setAttribute("aria-invalid", "true");
    first ??= el;
    const name =
      el.labels?.[0]?.querySelector("[data-field-label]")?.textContent ??
      el.getAttribute("aria-label") ??
      "This field";
    errors.push(
      v.valueMissing
        ? `${name} is required.`
        : v.tooShort
          ? `${name} needs at least ${el.minLength} characters.`
          : v.typeMismatch
            ? `${name} must be a full web address (https://…).`
            : `${name}: ${el.validationMessage}`,
    );
  }
  first?.focus();
  return errors;
}

/** Groups in tree order (each subgroup right under its parent) so indentation reads correctly. */
function containersInTreeOrder(model: GraphModel) {
  const ids = new Set(model.containers.map((box) => box.id));
  const parentOf = (id: string) => {
    const parent = model.entityById.get(id)?.groupId ?? "";
    return ids.has(parent) && parent !== id ? parent : "";
  };
  const ordered: GraphModel["containers"] = [];
  const seen = new Set<string>();
  const visit = (parent: string) => {
    for (const box of model.containers) {
      if (seen.has(box.id) || parentOf(box.id) !== parent) continue;
      seen.add(box.id);
      ordered.push(box);
      visit(box.id);
    }
  };
  visit("");
  // Anything unreachable (e.g. a parent cycle) keeps its original place at the end.
  for (const box of model.containers) if (!seen.has(box.id)) ordered.push(box);
  return ordered;
}

/** Options for a relationship endpoint: groups as an indented tree, then concepts by group. */
function useEndpointOptions(model: GraphModel): SelectItems {
  return useMemo(
    () => [
      {
        label: "Groups & subgroups",
        options: containersInTreeOrder(model).map((box) => ({ value: box.id, label: box.name, depth: box.depth })),
      },
      ...model.concepts.filter((c) => !c.groupId).map((c) => ({ value: c.id, label: c.name })),
      ...model.groups.map((g) => ({
        label: g.name,
        options: g.concepts.map((c) => ({ value: c.id, label: c.name })),
      })),
    ],
    [model],
  );
}

/* ------------------------------------------------------------------------- */
/* Concept / new node                                                         */
/* ------------------------------------------------------------------------- */

type NodeKind = "concept" | "group";

/** Subtle inline hint shown on a required field while temporarily empty during auto-save. */
function RequiredHint({ show }: { show: boolean }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.span
          key="required"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fluid}
          className="text-[11px] font-medium text-danger-soft"
        >
          Required
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** Static (non-clickable) check glyph for the auto-save status indicator. */
function StaticCheckIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("size-3.5 shrink-0", className)}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/** Subtle live auto-save status shown in the footer when editing existing nodes/groups. */
function AutoSaveIndicator({
  status,
  validation,
}: {
  status: AutoSaveStatus;
  validation: DraftValidation;
}) {
  const key =
    status === "pending" || status === "saving"
      ? "saving"
      : status === "invalid"
        ? "invalid"
        : status === "error"
          ? "error"
          : status === "saved"
            ? "saved"
            : "idle";

  const label =
    key === "saving"
      ? "Saving…"
      : key === "invalid"
        ? !validation.valid && validation.reason === "new-group-name-required"
          ? "Group name required"
          : "Name required"
        : key === "error"
          ? "Not saved"
          : "Saved";

  return (
    <div
      role="status"
      aria-live="polite"
      data-autosave-status={status}
      className="flex min-h-[22px] items-center"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={key}
          initial={{ opacity: 0, y: 2 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -2 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "inline-flex items-center gap-1.5 font-sans text-xs font-medium",
            key === "saved" && "text-accent",
            key === "idle" && "text-muted/80",
            key === "saving" && "text-muted",
            (key === "invalid" || key === "error") && "text-danger-soft",
          )}
        >
          {key === "saving" ? (
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-accent animate-pulse"
            />
          ) : key === "saved" || key === "idle" ? (
            <StaticCheckIcon />
          ) : (
            <span aria-hidden="true" className="size-1.5 rounded-full bg-danger-soft" />
          )}
          <span>{label}</span>
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

/** Coordinates debounced/immediate auto-save and flush-on-close/unmount for existing nodes and groups. */
function useEntityAutoSave({
  enabled,
  busy,
  snapshot,
  validation,
  onSave,
}: {
  enabled: boolean;
  busy: boolean;
  snapshot: NormalizedEntityDraft;
  validation: DraftValidation;
  onSave: (snapshot: NormalizedEntityDraft) => Promise<AutoSaveSaveResult<NormalizedEntityDraft>>;
}) {
  const [status, setStatus] = useState<AutoSaveStatus>("idle");
  const [errors, setErrors] = useState<string[]>([]);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const skipUnmountFlushRef = useRef(false);
  const signature = useMemo(() => serializeEntityDraft(snapshot), [snapshot]);

  const schedulerRef = useRef<AutoSaveScheduler<NormalizedEntityDraft> | null>(null);
  if (enabled && !schedulerRef.current) {
    schedulerRef.current = createAutoSaveScheduler<NormalizedEntityDraft>({
      initialSnapshot: snapshot,
      initialSignature: signature,
      getDelay: classifyAutoSaveDelay,
      onSave: (snap) => onSaveRef.current(snap),
      onStatusChange: (nextStatus, nextErrors) => {
        setStatus(nextStatus);
        setErrors(nextErrors);
      },
    });
  }

  useEffect(() => {
    if (!enabled) return;
    schedulerRef.current?.update(snapshot, signature, validation, busy);
  }, [enabled, snapshot, signature, validation, busy]);

  const prevBusyRef = useRef(busy);
  useEffect(() => {
    if (enabled && prevBusyRef.current && !busy) {
      schedulerRef.current?.notifyReady();
    }
    prevBusyRef.current = busy;
  }, [enabled, busy]);

  useEffect(() => {
    if (!enabled) return;
    const scheduler = schedulerRef.current;
    return () => {
      scheduler?.dispose(!skipUnmountFlushRef.current);
      schedulerRef.current = null;
    };
  }, [enabled]);

  const flush = useCallback(async () => {
    if (!enabled || !schedulerRef.current) return { ok: true };
    return schedulerRef.current.flush();
  }, [enabled]);

  const setSkipUnmountFlush = useCallback((skip: boolean) => {
    skipUnmountFlushRef.current = skip;
  }, []);

  return { status, errors, setErrors, flush, setSkipUnmountFlush };
}

function MeaningChoice({ value, onChange, disabled, label = "Meaning" }: {
  value: NodeMeaning;
  onChange: (value: NodeMeaning) => void;
  disabled: boolean;
  label?: string;
}) {
  return (
    <div>
      <div className="mb-1 text-sm">{label}</div>
      <Segmented<NodeMeaning> label={label} value={value} onChange={onChange} disabled={disabled}
        options={[{ value: "concept", label: "Concept" }, { value: "thing", label: "Thing" }]} />
    </div>
  );
}

function NodeType({ value, disabled, onChange, meaning, onMeaning }: {
  meaning: NodeMeaning;
  onMeaning: (meaning: NodeMeaning) => void;
  value: NodeKind;
  disabled: boolean;
  onChange: (kind: NodeKind) => void;
}) {
  return (
    <>
      <div data-tour-meaning>
        <MeaningChoice value={meaning} onChange={onMeaning} disabled={disabled} />
      </div>
      <div data-tour-structure>
        <div className="mb-1 text-sm">Structure</div>
        <Segmented<NodeKind>
          label="Structure"
          value={value}
          disabled={disabled}
          onChange={(kind) => {
            if (kind !== value) onChange(kind);
          }}
          options={[
            { value: "concept", label: "Single item" },
            { value: "group", label: "Group" },
          ]}
        />
      </div>
    </>
  );
}

export function NodeEditorForm({
  tree,
  busy,
  canEdit,
  canUpload = canEdit,
  model,
  concept,
  selectName,
  initialGroup,
  onPreview,
  onSave,
  onDelete,
  onCancel,
}: {
  busy: boolean;
  canEdit: boolean;
  canUpload?: boolean;
  tree: TaxonomyTree;
  model: GraphModel;
  concept?: ConceptView;
  selectName?: boolean;
  initialGroup?: string;
  onPreview?: (draft: NodePreview) => void;
  onSave: (
    draft: ConceptDraft,
    kind: NodeKind,
  ) => Promise<{ ok: boolean; errors?: string[]; createdGroupId?: string }>;
  onDelete?: () => Promise<{ ok: boolean; errors?: string[] }>;
  onCancel: () => void;
}) {
  const confirm = useConfirm();
  const isAutoSave = Boolean(concept);
  const [kind, setKind] = useState<NodeKind>("concept");
  const [meaning, setMeaning] = useState<NodeMeaning>(concept?.meaning ?? "concept");
  const [newGroupMeaning, setNewGroupMeaning] = useState<NodeMeaning>("concept");
  const isGroup = kind === "group";
  const [name, setName] = useState(concept?.name ?? "");
  const [groupId, setGroupId] = useState(
    concept?.subgroupId ?? concept?.groupId ?? initialGroup ?? "",
  );
  const [newGroupName, setNewGroupName] = useState("");
  useLayoutEffect(() => {
    if (concept) onPreview?.({ id: concept.id, name, meaning, kind, groupId: groupId === "__new__" ? "" : groupId,
      newGroupName: groupId === "__new__" ? newGroupName : undefined, newGroupMeaning });
  }, [onPreview, concept, name, meaning, kind, groupId, newGroupName, newGroupMeaning]);
  const [definition, setDefinition] = useState(concept?.definition ?? "");
  const [parentTags, setParentTags] = useState(
    concept ? concept.parentTags.join(", ") : "",
  );
  const [aliases, setAliases] = useState(
    concept ? concept.aliases.join(", ") : "",
  );
  const [questionPrompt, setQuestionPrompt] = useState(
    concept?.studyQuestion?.prompt ?? "",
  );
  const [questionAnswer, setQuestionAnswer] = useState(
    concept?.studyQuestion?.answer ?? "",
  );
  const linksDraft = useLinksDraft(concept?.sources ?? []);
  const attachmentsDraft = useAttachmentsDraft(
    model.subject.slug,
    concept?.attachments ?? [],
    canUpload,
  );
  const [visuals, setVisuals] = useState(concept?.visuals ?? []);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [manualErrors, setManualErrors] = useState<string[]>([]);

  const normalizedDraft = useMemo(
    () =>
      normalizeConceptDraft({
        kind,
        meaning,
        name,
        aliases,
        groupId,
        newGroupName,
        newGroupMeaning,
        definition,
        questionPrompt,
        questionAnswer,
        sources: linksDraft.links,
        attachments: attachmentsDraft.attachments,
        visuals,
        parentTags,
      }),
    [
      kind,
      meaning,
      name,
      aliases,
      groupId,
      newGroupName,
      newGroupMeaning,
      definition,
      questionPrompt,
      questionAnswer,
      linksDraft.links,
      attachmentsDraft.attachments,
      visuals,
      parentTags,
    ],
  );

  const validation = useMemo(
    () =>
      validateAutoSaveDraft({
        name,
        isNewParentGroup: groupId === "__new__",
        newGroupName,
        uploadingCount: attachmentsDraft.uploadingCount,
      }),
    [name, groupId, newGroupName, attachmentsDraft.uploadingCount],
  );

  const autoSave = useEntityAutoSave({
    enabled: isAutoSave && canEdit,
    busy,
    snapshot: normalizedDraft,
    validation,
    onSave: async (snap) => {
      const draft: ConceptDraft = {
        meaning: snap.meaning,
        newGroupMeaning: snap.newGroupMeaning,
        name: snap.name,
        aliases: snap.aliases,
        groupId: snap.groupId,
        newGroupName: snap.newGroupName || undefined,
        definition: snap.definition,
        studyQuestion: snap.studyQuestion,
        sources: snap.sources,
        attachments: snap.attachments,
        visuals: snap.visuals,
        parentTags: snap.parentTags,
      };
      const res = await onSave(draft, snap.kind);
      if (res.ok) {
        attachmentsDraft.markSaved();
        if (res.createdGroupId) {
          setGroupId(res.createdGroupId);
          setNewGroupName("");
          const savedSnapshot: NormalizedEntityDraft = {
            ...snap,
            groupId: res.createdGroupId,
            newGroupName: "",
            newGroupMeaning: "concept",
          };
          return {
            ok: true,
            savedSnapshot,
            savedSignature: serializeEntityDraft(savedSnapshot),
          };
        }
        return { ok: true };
      }
      if (snap.kind !== "concept" && (!res.errors || res.errors.length === 0)) {
        setKind("concept");
      }
      return { ok: false, errors: res.errors };
    },
  });

  const errors = isAutoSave ? autoSave.errors : manualErrors;
  const setErrors = isAutoSave ? autoSave.setErrors : setManualErrors;
  const disabled = isAutoSave ? deleting || !canEdit : saving || busy || !canEdit;

  const groupOptions = useMemo<SelectItems>(
    () => [
      { value: "", label: isGroup ? "Top level" : "Ungrouped" },
      ...containersInTreeOrder(model).map((g) => ({ value: g.id, label: g.name, depth: g.depth })),
      { value: "__new__", label: "+ New parent group…" },
    ],
    [model, isGroup],
  );

  async function handleClose() {
    if (isAutoSave) {
      await autoSave.flush();
    }
    attachmentsDraft.cleanupUnsaved();
    onCancel();
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isAutoSave) {
      if (!validation.valid) {
        validationErrors(e.currentTarget);
        return;
      }
      await handleClose();
      return;
    }
    if (disabled || attachmentsDraft.uploadingCount > 0) return;
    setErrors([]);

    if (!name.trim() || (groupId === "__new__" && !newGroupName.trim())) {
      setErrors(["Enter a name for each new node."]);
      return;
    }
    const invalid = validationErrors(e.currentTarget);
    if (invalid.length) {
      setErrors(invalid);
      return;
    }
    const committedLinks = linksDraft.commitLinks();
    if (!committedLinks.ok) {
      setErrors([committedLinks.error]);
      return;
    }

    const draft: ConceptDraft = {
      meaning, newGroupMeaning,
      name,
      aliases: aliases
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      groupId: groupId === "__new__" ? "" : groupId,
      newGroupName: groupId === "__new__" ? newGroupName : undefined,
      definition,
      studyQuestion:
        questionPrompt.trim() && questionAnswer.trim()
          ? { prompt: questionPrompt, answer: questionAnswer }
          : undefined,
      sources: committedLinks.links,
      attachments: attachmentsDraft.attachments,
      visuals,
      parentTags: parseParentTags(parentTags),
    };

    setSaving(true);
    const res = await onSave(draft, kind);
    setSaving(false);
    if (res.ok) {
      attachmentsDraft.markSaved();
    } else {
      setErrors(res.errors ?? [`Could not save node.`]);
    }
  }

  async function handleDelete() {
    if (disabled || !onDelete) return;
    const ok = await confirm({
      title: `Delete “${concept?.name ?? name}”?`,
      message: "Its relationships are removed too.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    autoSave.setSkipUnmountFlush(true);
    setDeleting(true);
    const res = await onDelete();
    setDeleting(false);
    if (!res.ok) {
      autoSave.setSkipUnmountFlush(false);
      setErrors(res.errors ?? ["Could not delete node."]);
    }
  }

  const details = (
    <div className="flex flex-col gap-3">
      <MarkdownField
        label="Definition"
        rows={4}
        value={definition}
        tourTarget
        onChange={setDefinition}
        onCancel={() => {
          if (!(isAutoSave ? deleting : busy || saving) && !hasBlockingOverlay(null)) {
            void handleClose();
          }
        }}
        placeholder="Optional — supports Markdown…"
      />

      <Field label="Parent tags">
        <ParentTagsInput
          tree={tree}
          entityId={concept?.id}
          className={fieldClass}
          value={parentTags}
          onChange={setParentTags}
          placeholder="e.g. neural-network-components, …"
        />
      </Field>

      <Field label="Aliases">
        <input
          className={fieldClass}
          data-tour-aliases
          value={aliases}
          onChange={(e) => setAliases(e.target.value)}
          placeholder="e.g. Multi-head attention, …"
        />
      </Field>

      <FieldGroup legend="Links">
        <LinksEditor
          links={linksDraft.links}
          draftUrl={linksDraft.draftUrl}
          linkError={linksDraft.linkError}
          onChangeLinks={linksDraft.setLinks}
          onChangeDraftUrl={linksDraft.setDraftUrl}
          onAddUrl={linksDraft.addUrl}
          disabled={disabled}
        />
      </FieldGroup>

      <FieldGroup legend="Attachments">
        <AttachmentsEditor
          slug={model.subject.slug}
          attachments={attachmentsDraft.attachments}
          uploadingCount={attachmentsDraft.uploadingCount}
          uploadError={attachmentsDraft.uploadError}
          onUploadFiles={attachmentsDraft.uploadFiles}
          onRemove={attachmentsDraft.removeAttachment}
          disabled={disabled}
          canUpload={canUpload}
        />
      </FieldGroup>

      <FieldGroup legend="Visuals">
        <VisualsEditor visuals={visuals} onChange={setVisuals} disabled={disabled} />
      </FieldGroup>

      <FieldGroup legend="Study question">
        <Field label="Question">
          <input
            className={fieldClass}
            value={questionPrompt}
            onChange={(e) => setQuestionPrompt(e.target.value)}
            placeholder="A short question that tests intuition…"
          />
        </Field>
        <Field label="Answer">
          <textarea
            className={textareaClass}
            rows={2}
            value={questionAnswer}
            onChange={(e) => setQuestionAnswer(e.target.value)}
            placeholder="Concise explanation…"
          />
        </Field>
      </FieldGroup>
    </div>
  );

  return (
    <EditorForm
      onSubmit={handleSubmit}
      onPaste={attachmentsDraft.handlePaste}
      onEscape={isAutoSave ? () => void handleClose() : undefined}
      inert={isAutoSave ? deleting : busy || saving}
    >
      <FormHeader
        heading={concept ? "Edit node" : "New node"}
        cancelLabel={isAutoSave ? "Close" : "Cancel"}
        onCancel={() => void handleClose()}
      />
      <NodeType
        meaning={meaning}
        onMeaning={setMeaning}
        value={kind}
        disabled={disabled}
        onChange={(value) => {
          setKind(value);
          setErrors([]);
        }}
      />

      <Field label="Name" extra={<RequiredHint show={isAutoSave && !name.trim()} />}>
        <input
          data-tour-node-name
          autoFocus={selectName}
          onFocus={selectName ? e => e.currentTarget.select() : undefined}
          className={fieldClass}
          required
          aria-invalid={isAutoSave && !name.trim() ? "true" : undefined}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={isGroup ? "e.g. Model architecture" : "e.g. Attention head"}
        />
      </Field>

      <Field label="Parent group">
        <Select className={selectClass} value={groupId} onChange={setGroupId} options={groupOptions} />
      </Field>

      <Reveal show={groupId === "__new__"}>
        <MeaningChoice label="Parent group meaning" value={newGroupMeaning} onChange={setNewGroupMeaning} disabled={disabled} />
        <Field
          label="New parent group"
          extra={<RequiredHint show={isAutoSave && groupId === "__new__" && !newGroupName.trim()} />}
        >
          <input
            className={fieldClass}
            required
            aria-invalid={isAutoSave && groupId === "__new__" && !newGroupName.trim() ? "true" : undefined}
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="e.g. Harmony & chords"
          />
        </Field>
      </Reveal>

      <Reveal show={!isGroup || !!concept}>{details}</Reveal>
      <Reveal show={isGroup && !concept}>
        <Disclosure
          title="Details"
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
          headerClassName="m-0 -mx-1.5 rounded-md px-1.5 py-1 text-sm text-muted hover:bg-accent/7 hover:text-accent"
          contentClassName="pt-3"
        >
          {details}
        </Disclosure>
      </Reveal>

      <ErrorList errors={errors} />

      <FormActions>
        {isAutoSave ? (
          <>
            <AutoSaveIndicator status={autoSave.status} validation={validation} />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="md"
                icon={CheckIcon}
                disabled={deleting}
                onClick={() => void handleClose()}
              >
                Done
              </Button>
              {canEdit && onDelete && (
                <IconButton
                  icon={TrashIcon}
                  label="Delete node"
                  variant="danger"
                  size="md"
                  disabled={deleting}
                  onClick={handleDelete}
                />
              )}
            </div>
          </>
        ) : (
          <Button
            type="submit"
            variant="solid"
            size="lg"
            icon={PlusIcon}
            disabled={disabled || attachmentsDraft.uploadingCount > 0}
          >
            {saving ? "Saving…" : isGroup ? "Create group" : "Create node"}
          </Button>
        )}
      </FormActions>
    </EditorForm>
  );
}

/* ------------------------------------------------------------------------- */
/* Relationship                                                               */
/* ------------------------------------------------------------------------- */

const DIRECTION_OPTIONS: SegmentOption<Direction>[] = [
  { value: "one", label: "One way", icon: ArrowRightIcon },
  { value: "both", label: "Two ways", icon: ChevronsLeftRightIcon },
  { value: "none", label: "Association", icon: Link2Icon },
];

export function RelationshipEditorForm({
  model,
  canUpload = true,
  initialFrom,
  fixedTo,
  relationship,
  onSave,
  onDelete,
  onCancel,
}: {
  model: GraphModel;
  canUpload?: boolean;
  initialFrom?: string;
  fixedTo?: string;
  relationship?: Relationship;
  onSave: (rel: RelationshipDraft) => Promise<{ ok: boolean; errors?: string[] }>;
  onDelete?: () => Promise<{ ok: boolean; errors?: string[] }>;
  onCancel: () => void;
}) {
  const confirm = useConfirm();
  const directionLabel = useId();
  const [from, setFrom] = useState(
    relationship?.from ?? initialFrom ?? model.concepts[0]?.id ?? "",
  );
  const [to, setTo] = useState(
    relationship?.to ?? fixedTo ??
      model.concepts.find((c) => c.id !== (relationship?.from ?? initialFrom))
        ?.id ??
      "",
  );
  const [direction, setDirection] = useState<Direction>(
    relationship?.direction ?? "one",
  );
  const [label, setLabel] = useState(relationship?.label ?? "");
  const [explanation, setExplanation] = useState(
    relationship?.explanation ?? "",
  );
  const linksDraft = useLinksDraft(relationship?.sources ?? []);
  const attachmentsDraft = useAttachmentsDraft(
    model.subject.slug,
    relationship?.attachments ?? [],
    canUpload,
  );
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const endpoints = useEndpointOptions(model);

  function handleCancel() {
    attachmentsDraft.cleanupUnsaved();
    onCancel();
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving || attachmentsDraft.uploadingCount > 0) return;
    setErrors([]);
    if (from === to) {
      setErrors(["Source and target must be different nodes."]);
      return;
    }
    const invalid = validationErrors(e.currentTarget);
    if (invalid.length) {
      setErrors(invalid);
      return;
    }
    const committedLinks = linksDraft.commitLinks();
    if (!committedLinks.ok) {
      setErrors([committedLinks.error]);
      return;
    }
    setSaving(true);
    const res = await onSave({
      id: relationship?.id,
      from,
      to,
      direction,
      label,
      explanation,
      sources: committedLinks.links,
      attachments: attachmentsDraft.attachments,
    });
    setSaving(false);
    if (res.ok) {
      attachmentsDraft.markSaved();
    } else {
      setErrors(res.errors ?? ["Could not save relationship."]);
    }
  }

  async function handleDelete() {
    if (!onDelete || !relationship) return;
    const name = (id: string) => model.entityById.get(id)?.name ?? id;
    const ok = await confirm({
      title: "Remove this relationship?",
      message: `${name(relationship.from)} ${relationship.label} ${name(relationship.to)}`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    setSaving(true);
    const res = await onDelete();
    setSaving(false);
    if (!res.ok) {
      setErrors(res.errors ?? ["Could not delete relationship."]);
    }
  }

  return (
    <EditorForm
      onSubmit={handleSubmit}
      onPaste={attachmentsDraft.handlePaste}
      inert={saving}
    >
      <FormHeader
        heading={relationship ? "Edit relationship" : fixedTo ? "New connection" : "New relationship"}
        onCancel={handleCancel}
      />

      {fixedTo ? (
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-muted">From</span>
          <strong>{model.entityById.get(from)?.name}</strong>
          <span className="text-muted">To</span>
          <strong>{model.entityById.get(to)?.name}</strong>
          <div className="col-span-2">
            <Button type="button" size="sm" disabled={saving} onClick={() => {
              setFrom(to);
              setTo(from);
            }}>Swap endpoints</Button>
          </div>
        </div>
      ) : (
        <Field label="From">
          <Select className={selectClass} value={from} onChange={setFrom} options={endpoints} />
        </Field>
      )}

      <div className="grid gap-3 @[340px]:grid-cols-2">
        <Field as="div" label="Direction" labelId={directionLabel}>
          <Segmented
            labelledBy={directionLabel}
            value={direction}
            onChange={setDirection}
            options={DIRECTION_OPTIONS}
          />
        </Field>
        <Field label="Label">
          <input
            className={cn(fieldClass, "h-[42px]")}
            required
            maxLength={48}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. produces, requires"
          />
        </Field>
      </div>

      {!fixedTo && (
        <Field label="To">
          <Select className={selectClass} value={to} onChange={setTo} options={endpoints} />
        </Field>
      )}

      <Field label="Explanation">
        <textarea
          className={textareaClass}
          rows={4}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="Optional — explain how or why these two nodes connect…"
        />
      </Field>

      <FieldGroup legend="Links">
        <LinksEditor
          links={linksDraft.links}
          draftUrl={linksDraft.draftUrl}
          linkError={linksDraft.linkError}
          onChangeLinks={linksDraft.setLinks}
          onChangeDraftUrl={linksDraft.setDraftUrl}
          onAddUrl={linksDraft.addUrl}
          disabled={saving}
        />
      </FieldGroup>

      <FieldGroup legend="Attachments">
        <AttachmentsEditor
          slug={model.subject.slug}
          attachments={attachmentsDraft.attachments}
          uploadingCount={attachmentsDraft.uploadingCount}
          uploadError={attachmentsDraft.uploadError}
          onUploadFiles={attachmentsDraft.uploadFiles}
          onRemove={attachmentsDraft.removeAttachment}
          disabled={saving}
          canUpload={canUpload}
        />
      </FieldGroup>

      <ErrorList errors={errors} />

      <FormActions>
        <Button
          type="submit"
          variant="solid"
          size="lg"
          icon={relationship ? CheckIcon : PlusIcon}
          disabled={saving || attachmentsDraft.uploadingCount > 0}
        >
          {saving
            ? "Saving…"
            : relationship
              ? "Save relationship"
              : fixedTo ? "Add connection" : "Add relationship"}
        </Button>
        {relationship && onDelete && (
          <IconButton
            icon={TrashIcon}
            label="Remove relationship"
            variant="danger"
            size="lg"
            disabled={saving}
            onClick={handleDelete}
          />
        )}
      </FormActions>
    </EditorForm>
  );
}

/* ------------------------------------------------------------------------- */
/* New mind map                                                                  */
/* ------------------------------------------------------------------------- */

export function NewGraphModal({
  simple = false,
  onCreate,
  onClose,
}: {
  simple?: boolean;
  onCreate: (input: CreateGraphInput) => Promise<void>;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [title, setTitle] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [scope, setScope] = useState("");
  const [firstGroupMeaning, setFirstGroupMeaning] = useState<NodeMeaning>("concept");
  const [firstConceptMeaning, setFirstConceptMeaning] = useState<NodeMeaning>("concept");
  const [firstGroupName, setFirstGroupName] = useState("Core concepts");
  const [firstConceptName, setFirstConceptName] = useState("");
  const [firstConceptDefinition, setFirstConceptDefinition] = useState("");
  const [groupSource, setGroupSource] = useState<LibraryNode>();
  const [conceptSource, setConceptSource] = useState<LibraryNode>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const previewSlug = toSlug(customSlug || title) || "my-mind-map";
  const savePath = `Local folder: ${previewSlug}/`;

  // The parent unmounts this component on close, so play the dialog's exit
  // animation first and report the close once it has finished.
  function close() {
    if (saving) return;
    setOpen(false);
    window.setTimeout(onClose, 240);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const invalid = validationErrors(e.currentTarget);
    if (invalid.length) {
      setError(invalid.join(" "));
      return;
    }
    setSaving(true);
    try {
      await onCreate(simple ? { title, slug: previewSlug } : {
        title,
        slug: previewSlug,
        scope: scope.trim() || undefined,
        firstGroupMeaning,
        firstConceptMeaning,
        firstGroupName: firstGroupName.trim() || undefined,
        firstConceptName: firstConceptName.trim() || undefined,
        firstConceptDefinition: firstConceptDefinition.trim() || undefined,
        firstGroupRef: groupSource?.places[0],
        firstConceptRef: conceptSource?.places[0],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="New mind map"
      dismissable={!saving}
      className="max-w-[520px]"
    >
      <form
        noValidate
        className="flex flex-col gap-3 font-sans text-sm leading-[1.45]"
        onSubmit={handleSubmit}
        onInput={(e) => (e.target as HTMLElement).removeAttribute("aria-invalid")}
      >
        <Field label="What do you want to learn about?">
          <input
            className={fieldClass}
            autoFocus
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. The solar system"
          />
        </Field>

        {!simple && (
          <Disclosure
            title="More options"
            headerClassName="rounded-control px-1.5 py-1 text-sm text-muted hover:bg-accent/7 hover:text-accent"
            contentClassName="flex flex-col gap-3 pt-3"
          >
            <TwoCol>
              <Field label="Folder">
                <input
                  className={fieldClass}
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                  placeholder={previewSlug}
                />
              </Field>
              <Field label="First group">
                <NodeNameInput
                  className={fieldClass}
                  value={firstGroupName}
                  suggest={!groupSource}
                  onReuse={(node) => {
                    setGroupSource(node);
                    setFirstGroupName(node.name);
                  }}
                  onChange={(name) => {
                    setFirstGroupName(name);
                    setGroupSource(undefined);
                  }}
                  placeholder="Core concepts"
                />
              </Field>
            </TwoCol>

            <MeaningChoice label="First group meaning" value={firstGroupMeaning} onChange={setFirstGroupMeaning} disabled={saving || !!groupSource} />
            <Field label="Scope">
              <input
                className={fieldClass}
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                placeholder="What this mind map covers and who it is for…"
              />
            </Field>

            <FieldGroup legend="Starter single item">
              <MeaningChoice value={firstConceptMeaning} onChange={setFirstConceptMeaning} disabled={saving || !!conceptSource} />
              <Field label="Name">
                <NodeNameInput
                  className={fieldClass}
                  value={firstConceptName}
                  suggest={!conceptSource}
                  onReuse={(node) => {
                    setConceptSource(node);
                    setFirstConceptName(node.name);
                  }}
                  onChange={(name) => {
                    setFirstConceptName(name);
                    setConceptSource(undefined);
                  }}
                  placeholder={title.trim() || "Defaults to subject title"}
                />
              </Field>
              {/* A reused node brings its own definition. */}
              {!conceptSource && <MarkdownField
                label="Definition"
                rows={3}
                extra={<Counter count={firstConceptDefinition.trim().length} min={20} optional />}
                value={firstConceptDefinition}
                onChange={setFirstConceptDefinition}
                placeholder="Optional starting definition — supports Markdown…"
              />}
            </FieldGroup>

            <Tooltip content="Saved locally with an automatic grouped layout">
              <p className="m-0 flex min-w-0 items-center gap-1.5 self-start text-xs text-muted" tabIndex={0}>
                <FolderPlusIcon size={14} aria-hidden="true" className="shrink-0" />
                <code className="truncate font-mono text-xs text-accent">{savePath}</code>
              </p>
            </Tooltip>
          </Disclosure>
        )}

        <ErrorList errors={error ? [error] : []} />

        <div className="mt-1.5 flex justify-end">
          <Button type="submit" variant="solid" size="lg" icon={PlusIcon} disabled={saving || !title.trim()}>
            {saving ? "Creating…" : "Create mind map"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ------------------------------------------------------------------------- */
/* Group                                                                      */
/* ------------------------------------------------------------------------- */

export function GroupEditorForm({
  slug,
  tree,
  group,
  busy,
  canEdit,
  canUpload = canEdit,
  onDelete,
  onPreview,
  onSave,
  onCancel,
}: {
  slug: string;
  group: GraphEntity;
  busy: boolean;
  canEdit: boolean;
  canUpload?: boolean;
  tree: TaxonomyTree;
  onDelete: EditorAction;
  onPreview?: (draft: NodePreview) => void;
  onSave: (draft: GroupDraft, kind: NodeKind) => Promise<{ ok: boolean; errors?: string[] }>;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<NodeKind>("group");
  const [meaning, setMeaning] = useState<NodeMeaning>(group.meaning);
  const [name, setName] = useState(group.name);
  useLayoutEffect(() => {
    if (group) onPreview?.({ id: group.id, name, meaning, kind });
  }, [onPreview, group, name, meaning, kind]);
  const [definition, setDefinition] = useState(group.definition ?? "");
  const [parentTags, setParentTags] = useState(group.parentTags.join(", "));
  const [aliases, setAliases] = useState(group.aliases.join(", "));
  const [questionPrompt, setQuestionPrompt] = useState(
    group.studyQuestion?.prompt ?? "",
  );
  const [questionAnswer, setQuestionAnswer] = useState(
    group.studyQuestion?.answer ?? "",
  );
  const linksDraft = useLinksDraft(group.sources);
  const attachmentsDraft = useAttachmentsDraft(slug, group.attachments, canUpload);
  const [visuals, setVisuals] = useState(group.visuals);

  const [deleting, setDeleting] = useState(false);

  const normalizedDraft = useMemo(
    () =>
      normalizeGroupDraft({
        kind,
        meaning,
        name,
        aliases,
        definition,
        questionPrompt,
        questionAnswer,
        sources: linksDraft.links,
        attachments: attachmentsDraft.attachments,
        visuals,
        parentTags,
      }),
    [
      kind,
      meaning,
      name,
      aliases,
      definition,
      questionPrompt,
      questionAnswer,
      linksDraft.links,
      attachmentsDraft.attachments,
      visuals,
      parentTags,
    ],
  );

  const validation = useMemo(
    () =>
      validateAutoSaveDraft({
        name,
        uploadingCount: attachmentsDraft.uploadingCount,
      }),
    [name, attachmentsDraft.uploadingCount],
  );

  const autoSave = useEntityAutoSave({
    enabled: canEdit,
    busy,
    snapshot: normalizedDraft,
    validation,
    onSave: async (snap) => {
      const res = await onSave(
        {
          meaning: snap.meaning,
          name: snap.name,
          aliases: snap.aliases,
          definition: snap.definition || undefined,
          studyQuestion: snap.studyQuestion,
          sources: snap.sources,
          attachments: snap.attachments,
          visuals: snap.visuals,
          parentTags: snap.parentTags,
        },
        snap.kind,
      );
      if (res.ok) {
        attachmentsDraft.markSaved();
        return { ok: true };
      }
      if (snap.kind !== "group" && (!res.errors || res.errors.length === 0)) {
        setKind("group");
      }
      return { ok: false, errors: res.errors };
    },
  });

  const errors = autoSave.errors;
  const setErrors = autoSave.setErrors;
  const disabled = deleting || !canEdit;

  async function handleClose() {
    await autoSave.flush();
    attachmentsDraft.cleanupUnsaved();
    onCancel();
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!validation.valid) {
      validationErrors(e.currentTarget);
      return;
    }
    await handleClose();
  }

  async function handleDelete() {
    if (disabled) return;
    autoSave.setSkipUnmountFlush(true);
    setDeleting(true);
    try {
      const result = await onDelete();
      if (!result?.ok) {
        autoSave.setSkipUnmountFlush(false);
        if (result && result.errors?.length) setErrors(result.errors);
      }
    } catch (error) {
      autoSave.setSkipUnmountFlush(false);
      setErrors([String(error)]);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <EditorForm
      onSubmit={handleSubmit}
      onPaste={attachmentsDraft.handlePaste}
      onEscape={() => void handleClose()}
      inert={deleting}
    >
      <FormHeader heading={"Edit node"} cancelLabel="Close" onCancel={() => void handleClose()} />
      <NodeType
        meaning={meaning}
        onMeaning={setMeaning}
        value={kind}
        disabled={disabled}
        onChange={(value) => {
          setKind(value);
          setErrors([]);
        }}
      />

      <Field label="Name" extra={<RequiredHint show={!name.trim()} />}>
        <input
          className={fieldClass}
          required
          aria-invalid={!name.trim() ? "true" : undefined}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>

      <MarkdownField
        label={kind === "group" ? "Description" : "Definition"}
        rows={4}
        value={definition}
        tourTarget
        onChange={setDefinition}
        onCancel={() => {
          if (!deleting && !hasBlockingOverlay(null)) {
            void handleClose();
          }
        }}
        placeholder="Describe what this group represents — supports Markdown…"
      />

      <Field label="Parent tags">
        <ParentTagsInput
          tree={tree}
          entityId={group.id}
          className={fieldClass}
          value={parentTags}
          onChange={setParentTags}
          placeholder="e.g. machine-learning, …"
        />
      </Field>

      <Field label="Aliases">
        <input
          className={fieldClass}
          value={aliases}
          onChange={(e) => setAliases(e.target.value)}
          placeholder="Comma separated"
        />
      </Field>

      <FieldGroup legend="Links">
        <LinksEditor
          links={linksDraft.links}
          draftUrl={linksDraft.draftUrl}
          linkError={linksDraft.linkError}
          onChangeLinks={linksDraft.setLinks}
          onChangeDraftUrl={linksDraft.setDraftUrl}
          onAddUrl={linksDraft.addUrl}
          disabled={disabled}
        />
      </FieldGroup>

      <FieldGroup legend="Attachments">
        <AttachmentsEditor
          slug={slug}
          attachments={attachmentsDraft.attachments}
          uploadingCount={attachmentsDraft.uploadingCount}
          uploadError={attachmentsDraft.uploadError}
          onUploadFiles={attachmentsDraft.uploadFiles}
          onRemove={attachmentsDraft.removeAttachment}
          disabled={disabled}
          canUpload={canUpload}
        />
      </FieldGroup>

      <FieldGroup legend="Visuals">
        <VisualsEditor visuals={visuals} onChange={setVisuals} disabled={disabled} />
      </FieldGroup>

      <FieldGroup legend="Study question">
        <Field label="Question">
          <input
            className={fieldClass}
            value={questionPrompt}
            onChange={(e) => setQuestionPrompt(e.target.value)}
          />
        </Field>
        <Field label="Answer">
          <textarea
            className={textareaClass}
            rows={2}
            value={questionAnswer}
            onChange={(e) => setQuestionAnswer(e.target.value)}
          />
        </Field>
      </FieldGroup>

      <ErrorList errors={errors} />

      <FormActions>
        <AutoSaveIndicator status={autoSave.status} validation={validation} />
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="md"
            icon={CheckIcon}
            disabled={deleting}
            onClick={() => void handleClose()}
          >
            Done
          </Button>
          {canEdit && (
            <IconButton
              icon={TrashIcon}
              label="Delete group"
              variant="danger"
              size="md"
              disabled={disabled}
              onClick={() => void handleDelete()}
            />
          )}
        </div>
      </FormActions>
    </EditorForm>
  );
}

/* ------------------------------------------------------------------------- */
/* Q&A or note                                                                */
/* ------------------------------------------------------------------------- */

export function AddQaNoteForm({
  entityName,
  onSave,
  onCancel,
}: {
  entityName: string;
  onSave: (
    item:
      | { kind: "qa"; prompt: string; answer: string }
      | { kind: "note"; text: string },
  ) => Promise<{ ok: boolean; errors?: string[] }>;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<"qa" | "note">("qa");
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [noteText, setNoteText] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors([]);
    const invalid = validationErrors(e.currentTarget);
    if (invalid.length) {
      setErrors(invalid);
      return;
    }
    setSaving(true);
    const res = await onSave(
      kind === "qa"
        ? { kind: "qa", prompt, answer }
        : { kind: "note", text: noteText },
    );
    setSaving(false);
    if (!res.ok) {
      setErrors(res.errors ?? ["Could not save entry."]);
    }
  }

  return (
    <EditorForm onSubmit={handleSubmit} inert={saving}>
      <FormHeader heading={<>Q&amp;A or note · {entityName}</>} onCancel={onCancel} />

      <Segmented
        label="Entry type"
        value={kind}
        onChange={setKind}
        options={[
          { value: "qa", label: "Question & answer", icon: CircleHelpIcon },
          { value: "note", label: "Note", icon: FilePenLineIcon },
        ]}
      />

      <Reveal show={kind === "qa"} className="flex flex-col gap-3">
        <Field label="Question">
          <input
            className={fieldClass}
            autoFocus
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Does the entire model still need to be loaded in memory?"
          />
        </Field>
        <Field label="Answer">
          <textarea
            className={textareaClass}
            required
            rows={5}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Clear, first-principles answer…"
          />
        </Field>
      </Reveal>
      <Reveal show={kind === "note"}>
        <Field label="Note">
          <textarea
            className={textareaClass}
            autoFocus
            required
            rows={5}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Write a key takeaway, analogy, or reminder in your own words…"
          />
        </Field>
      </Reveal>

      <ErrorList errors={errors} />

      <FormActions>
        <Button type="submit" variant="solid" size="lg" icon={PlusIcon} disabled={saving}>
          {saving ? "Saving…" : kind === "qa" ? "Add Q&A" : "Add note"}
        </Button>
      </FormActions>
    </EditorForm>
  );
}

export function RenameGraphModal({
  title,
  onClose,
  onRename,
}: {
  title: string;
  onClose: () => void;
  onRename: (title: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const disabled = saving || !draft.trim() || draft.trim() === title;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    setSaving(true);
    setError("");
    try {
      await onRename(draft);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <Dialog open title="Rename mind map" closeLabel={saving ? false : "Close"} onClose={onClose} dismissable={!saving} className="max-w-[440px]">
      <form className="flex flex-col gap-3 font-sans text-sm" onSubmit={submit}>
        <Field label="Mind map title">
          <input
            className={fieldClass}
            required
            readOnly={saving}
            value={draft}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              setDraft(event.target.value);
              setError("");
            }}
          />
        </Field>
        <ErrorList errors={error ? [error] : []} />
        <FormActions>
          <Button type="button" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="solid" icon={CheckIcon} disabled={disabled}>
            {saving ? "Saving..." : "Rename"}
          </Button>
        </FormActions>
      </form>
    </Dialog>
  );
}
