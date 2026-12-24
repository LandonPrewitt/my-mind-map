import type { LibraryNode } from "./engine/sharedNodes";
import { NodeNameInput } from "./NodeNameInput";
import type { Scene } from "./TourIllustration";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  isQuestionAnswered,
  type DatasetBundle,
  type Direction,
  type NodeMeaning,
  type Question,
} from "./schema";
import type { GraphEntity, GraphModel } from "./engine/graphModel";
import {
  addQuestionToBundle,
  computeAffiliatedNodeIds,
  deleteQuestionFromBundle,
  findMatchingTextRanges,
  groupQuestions,
  isUnresolvedNode,
  relationshipKey,
  unlinkNodeFromQuestionInBundle,
  attachNodeToQuestionInBundle,
  updateConceptDefinitionInBundle,
  updateQuestionInBundle,
  QuestionMatcher,
} from "./engine/questions";
import { ArrowRightIcon } from "./components/icons/arrow-right";
import { CheckIcon } from "./components/icons/check";
import { ChevronDownIcon } from "./components/icons/chevron-down";
import { ChevronLeftIcon } from "./components/icons/chevron-left";
import { ChevronUpIcon } from "./components/icons/chevron-up";
import { ChevronsLeftRightIcon } from "./components/icons/chevrons-left-right";
import { CircleHelpIcon } from "./components/icons/circle-help";
import { Link2Icon } from "./components/icons/link-2";
import { PlusIcon } from "./components/icons/plus";
import { RotateCcwIcon } from "./components/icons/rotate-ccw";
import { SquarePenIcon } from "./components/icons/square-pen";
import { TrashIcon } from "./components/icons/trash";
import { XIcon } from "./components/icons/x";
import { Button } from "./components/ui/Button";
import { useConfirm } from "./components/ui/ConfirmDialog";
import { Disclosure } from "./components/ui/Disclosure";
import { IconButton } from "./components/ui/IconButton";
import { Select, type SelectItems } from "./components/ui/Select";
import { Tooltip } from "./components/ui/Tooltip";
import { cn } from "./lib/cn";

const fluid = [0.22, 1, 0.36, 1] as const;

const fieldClass =
  "w-full rounded-control border border-line bg-canvas px-2.5 py-1.5 font-sans text-sm text-ink placeholder:text-muted focus-visible:border-accent focus-visible:outline-none";

const textareaClass = cn(fieldClass, "resize-y leading-relaxed");

function formatTimestamp(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function directionArrow(direction: Direction): string {
  if (direction === "both") return "↔";
  if (direction === "none") return "—";
  return "→";
}

function readTextareaSelection(el: HTMLTextAreaElement): string {
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  if (end <= start) return "";
  return el.value.slice(start, end).trim().replace(/\s+/g, " ");
}

function readDomSelection(container: HTMLElement | null): string {
  if (!container) return "";
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return "";
  const range = sel.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return "";
  return sel.toString().trim().replace(/\s+/g, " ");
}

/** Renders text with subtle clickable underlines on detected existing node names. */
function AnnotatedText({
  prompt = false,
  text,
  entities,
  excludedIds,
  entityById,
  onJumpToEntity,
  onSelectPhrase,
  className,
}: {
  prompt?: boolean;
  text: string;
  entities: QuestionMatcher;
  excludedIds: ReadonlySet<string>;
  entityById: Map<string, GraphEntity>;
  onJumpToEntity: (id: string) => void;
  onSelectPhrase?: (phrase: string) => void;
  className?: string;
}) {
  const boxRef = useRef<HTMLParagraphElement>(null);
  const ranges = useMemo(
    () => findMatchingTextRanges(text, entities, excludedIds),
    [text, entities, excludedIds],
  );

  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) parts.push(text.slice(cursor, r.start));
    const entity = entityById.get(r.entityId);
    parts.push(
      <Tooltip key={`${r.start}-${r.end}`} content={entity ? `Open ${entity.name}` : "Open node"} describe={false}>
        <button
          type="button"
          onClick={(e) => {
            // Do not navigate if the user just dragged to select text.
            if (window.getSelection()?.toString().trim()) return;
            e.stopPropagation();
            onJumpToEntity(r.entityId);
          }}
          className="inline cursor-pointer rounded-[3px] border-b border-dashed border-accent/70 bg-accent/8 px-0.5 text-inherit transition hover:bg-accent/18 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
        >
          {text.slice(r.start, r.end)}
        </button>
      </Tooltip>,
    );
    cursor = r.end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));

  return (
    <p
      ref={boxRef}
      data-tour-phrases={prompt || undefined}
      data-tour-saved-answer={!prompt || undefined}
      onMouseUp={() => {
        if (!onSelectPhrase) return;
        const phrase = readDomSelection(boxRef.current);
        if (phrase && phrase.length <= 80) onSelectPhrase(phrase);
      }}
      className={cn("m-0 whitespace-pre-wrap select-text", className)}
    >
      {parts}
    </p>
  );
}

type ExtractMode =
  | null
  | { kind: "node"; phrase: string }
  | { kind: "relationship"; phrase: string };

function ExtractionPanel({
  phrase,
  mode,
  onChangeMode,
  onDismiss,
  model,
  affiliatedIds,
  busy,
  onCreateNode,
  onCreateRelationship,
}: {
  phrase: string;
  mode: ExtractMode;
  onChangeMode: (next: ExtractMode) => void;
  onDismiss: () => void;
  model: GraphModel;
  affiliatedIds: string[];
  busy: boolean;
  onCreateNode: (input: {
    name: string;
    meaning: NodeMeaning;
    groupId: string;
    reuse?: LibraryNode;
  }) => Promise<{ ok: boolean; errors?: string[] }>;
  onCreateRelationship: (input: {
    from: string;
    to: string;
    direction: Direction;
    label: string;
    explanation: string;
  }) => Promise<{ ok: boolean; errors?: string[] }>;
}) {
  const [nodeName, setNodeName] = useState(phrase);
  const [reuse, setReuse] = useState<LibraryNode>();
  const here = useMemo(
    () => ({ slug: model.subject.slug, takenNames: model.concepts.map((c) => c.name) }),
    [model],
  );
  const [meaning, setMeaning] = useState<NodeMeaning>("concept");
  const [groupId, setGroupId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setNodeName(phrase);
    setReuse(undefined);
    setError("");
  }, [phrase]);

  const groupOptions = useMemo<SelectItems>(
    () => [
      { value: "", label: "Ungrouped" },
      ...model.containers.map((g) => ({
        value: g.id,
        label: g.name,
        depth: g.depth,
      })),
    ],
    [model.containers],
  );

  const canRel = model.entityById.size >= 2;

  async function submitNode() {
    if (!nodeName.trim() || saving || busy) return;
    setError("");
    setSaving(true);
    const res = await onCreateNode({ name: nodeName.trim(), meaning, groupId, reuse });
    setSaving(false);
    if (res.ok) onDismiss();
    else setError(res.errors?.join(" ") || "Could not create node.");
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.16, ease: fluid }}
      data-tour-extract
      className="mt-2 rounded-card border border-accent/35 bg-accent/6 p-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-sans text-xs font-semibold text-accent">
          “{phrase}”
        </span>
        <div className="flex flex-none items-center gap-1">
          {!mode && (
            <>
              <Button
                size="sm"
                variant="solid"
                icon={PlusIcon}
                disabled={busy}
                data-tour-extract-node
                onClick={() => onChangeMode({ kind: "node", phrase })}
              >
                Node
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon={Link2Icon}
                disabled={busy || !canRel}
                data-tour-extract-link
                onClick={() => onChangeMode({ kind: "relationship", phrase })}
              >
                Link
              </Button>
            </>
          )}
          <IconButton
            icon={XIcon}
            label="Dismiss selection"
            variant="ghost"
            size="sm"
            onClick={onDismiss}
          />
        </div>
      </div>

      {mode?.kind === "node" && (
        <div className="mt-2.5 flex flex-col gap-2">
          <NodeNameInput
            here={here}
            suggest={!reuse}
            onReuse={(node) => {
              setReuse(node);
              setNodeName(node.name);
            }}
            openOnFocus
            aria-label="New node title"
            className={fieldClass}
            value={nodeName}
            onChange={(name) => {
              setNodeName(name);
              setReuse(undefined);
            }}
            placeholder="Node title"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submitNode();
              }
            }}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <div className="flex rounded-control border border-line bg-surface p-0.5" role="group" aria-label="Node meaning">
              {(["concept", "thing"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={meaning === m}
                  // A reused node keeps its own meaning.
                  disabled={!!reuse}
                  onClick={() => setMeaning(m)}
                  className={cn(
                    "flex-1 cursor-pointer rounded-[4px] py-1 text-xs font-medium capitalize transition disabled:cursor-default disabled:opacity-45",
                    meaning === m
                      ? "bg-accent text-on-accent"
                      : "text-muted hover:text-ink",
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
            <Select
              aria-label="Group"
              value={groupId}
              onChange={setGroupId}
              size="sm"
              options={groupOptions}
            />
          </div>
          {error && <p className="m-0 text-xs text-danger-soft">{error}</p>}
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" onClick={onDismiss}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="solid"
              icon={PlusIcon}
              disabled={!nodeName.trim() || saving || busy}
              onClick={() => void submitNode()}
            >
              {saving ? "Adding…" : "Create node"}
            </Button>
          </div>
        </div>
      )}

      {mode?.kind === "relationship" && (
        <InlineRelationshipAdder
          model={model}
          affiliatedIds={affiliatedIds}
          initialLabel={phrase.slice(0, 48)}
          submitLabel="Create link"
          busy={busy}
          onCancel={onDismiss}
          onSubmit={async (input) => {
            const res = await onCreateRelationship(input);
            if (res.ok) onDismiss();
            return res;
          }}
        />
      )}
    </motion.div>
  );
}

function NodeChip({
  entity,
  canEdit,
  onJump,
  onUnlink,
}: {
  entity: GraphEntity;
  canEdit: boolean;
  onJump: () => void;
  onUnlink?: () => void;
}) {
  const unresolved = isUnresolvedNode(entity);
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full border bg-surface py-0.5 pr-1 pl-2 text-xs transition",
        unresolved
          ? "border-dashed border-warning/70 text-ink"
          : "border-line text-ink",
      )}
    >
      <Tooltip
        content={unresolved ? `${entity.name} — needs definition` : `Open ${entity.name}`}
        describe={false}
      >
        <button
          type="button"
          data-tour-node-chip
          onClick={(e) => {
            e.stopPropagation();
            onJump();
          }}
          className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 bg-transparent p-0 text-left font-sans text-xs font-medium text-inherit hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
        >
          <i
            aria-hidden="true"
            className="size-2 flex-none rounded-full"
            style={{ background: entity.color }}
          />
          <span className="truncate">{entity.name}</span>
          {unresolved && (
            <i
              aria-label="Unresolved node"
              className="size-1.5 flex-none rounded-full bg-warning"
            />
          )}
        </button>
      </Tooltip>
      {canEdit && onUnlink && (
        <button
          type="button"
          aria-label={`Unlink ${entity.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onUnlink();
          }}
          className="grid size-4 flex-none cursor-pointer place-items-center rounded-full text-muted transition hover:bg-danger-soft/15 hover:text-danger-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <XIcon size={11} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

export type QuestionsPaneProps = {
  tourScene?: Scene;
  open: boolean;
  model: GraphModel;
  bundle: DatasetBundle;
  canEdit: boolean;
  busy: boolean;
  selectedQuestionId: string;
  onSelectQuestion: (id: string) => void;
  onClose: () => void;
  onJumpToEntity: (entityId: string) => void;
  onEditEntity: (entityId: string) => void;
  onCreateNodeFromQuestion: (input: {
    name: string;
    meaning: NodeMeaning;
    groupId: string;
    questionId?: string;
    linkedNodeIds: string[];
    reuse?: LibraryNode;
  }) => Promise<{ ok: boolean; nodeId?: string; errors?: string[] }>;
  onCreateRelationshipFromQuestion: (input: {
    from: string;
    to: string;
    direction: Direction;
    label: string;
    explanation: string;
    questionId?: string;
  }) => Promise<{ ok: boolean; relationshipId?: string; errors?: string[] }>;
  onSaveBundle: (next: DatasetBundle) => Promise<{ ok: boolean; errors?: string[] }>;
};

export function QuestionsPane({
  tourScene,
  open,
  model,
  bundle,
  canEdit,
  busy,
  selectedQuestionId,
  onSelectQuestion,
  onClose,
  onJumpToEntity,
  onEditEntity,
  onCreateNodeFromQuestion,
  onCreateRelationshipFromQuestion,
  onSaveBundle,
}: QuestionsPaneProps) {
  const confirm = useConfirm();
  const [sortOrder, setSortOrder] = useState<"oldest" | "newest">("oldest");
  const [composing, setComposing] = useState(false);

  // New question composer state
  const [draftPrompt, setDraftPrompt] = useState("");
  const [draftManualNodes, setDraftManualNodes] = useState<string[]>([]);
  const [draftUnlinkedNodes, setDraftUnlinkedNodes] = useState<string[]>([]);
  const [draftRelIds, setDraftRelIds] = useState<string[]>([]);
  const [draftSelection, setDraftSelection] = useState("");
  const [draftExtractMode, setDraftExtractMode] = useState<ExtractMode>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  const entities = useMemo(() => new QuestionMatcher(model.entityById.values()), [model.entityById]);
  const validIds = useMemo(() => new Set(model.entityById.keys()), [model.entityById]);

  const draftAffiliatedIds = useMemo(
    () =>
      computeAffiliatedNodeIds({
        prompt: draftPrompt,
        manualNodeIds: draftManualNodes,
        unlinkedNodeIds: draftUnlinkedNodes,
        entities,
        validIds,
      }),
    [draftPrompt, draftManualNodes, draftUnlinkedNodes, entities, validIds],
  );

  const { unanswered, answered } = useMemo(
    () => groupQuestions(model.questions, sortOrder),
    [model.questions, sortOrder],
  );

  const body = useRef<HTMLDivElement>(null);
  const [showUnanswered, setShowUnanswered] = useState(true);
  const [showAnswered, setShowAnswered] = useState(true);
  // Choose once on entry. Subsequent edits or manual collapse belong to the learner.
  const entered = useRef<Scene | undefined>(undefined);
  const questionScene = tourScene === "answer" || tourScene === "pieces" || tourScene === "link" ||
    tourScene === "together" || tourScene === "define" ? tourScene : undefined;

  useLayoutEffect(() => {
    if (!questionScene) {
      entered.current = undefined;
      return;
    }
    if (!open || entered.current === questionScene) return;
    entered.current = questionScene;
    const current = model.questions.find(q => q.id === selectedQuestionId);
    const candidates = current ? [current, ...model.questions.filter(q => q !== current)] : model.questions;
    const preferred = candidates.find(q => {
      if (questionScene === "answer") return !isQuestionAnswered(q);
      if (questionScene === "link") return isQuestionAnswered(q);
      if (questionScene === "pieces") return true;
      const ids = computeAffiliatedNodeIds({
        prompt: q.prompt, answer: q.answer, manualNodeIds: q.nodeIds,
        unlinkedNodeIds: q.unlinkedNodeIds ?? [], entities, validIds,
      });
      if (questionScene === "together") return ids.length > 0;
      return ids.some(id => {
        const entity = model.entityById.get(id);
        return entity && isUnresolvedNode(entity);
      });
    }) ?? candidates[0];
    if (!preferred) return;
    if (isQuestionAnswered(preferred)) setShowAnswered(true);
    else setShowUnanswered(true);
    if (preferred !== current) onSelectQuestion(preferred.id);
  }, [open, questionScene, model, selectedQuestionId, entities, validIds, onSelectQuestion]);

  const selectedAnswered = answered.some(q => q.id === selectedQuestionId);
  useEffect(() => {
    if (!open || !selectedQuestionId) return;
    if (selectedAnswered) setShowAnswered(true);
    else setShowUnanswered(true);
    // The tour scrolls to an individual field, which may be well below the card header.
    if (questionScene) return;
    // Scroll just the ledger, without moving the map or the surrounding page.
    const reveal = () => {
      const list = body.current;
      const card = list?.querySelector("[data-selected-question]");
      if (list && card) list.scrollTop += card.getBoundingClientRect().top - list.getBoundingClientRect().top - 8;
    };
    const frame = requestAnimationFrame(reveal);
    const settled = window.setTimeout(reveal, 300);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settled);
    };
  }, [open, selectedQuestionId, selectedAnswered, questionScene]);

  async function handleCreateQuestion() {
    if (!draftPrompt.trim() || savingDraft || busy || !canEdit) return;
    setSavingDraft(true);
    const { bundle: next, questionId } = addQuestionToBundle(bundle, {
      prompt: draftPrompt,
      nodeIds: draftAffiliatedIds,
      unlinkedNodeIds: draftUnlinkedNodes,
      relationshipIds: draftRelIds,
    });
    const res = await onSaveBundle(next);
    setSavingDraft(false);
    if (res.ok) {
      setDraftPrompt("");
      setDraftManualNodes([]);
      setDraftUnlinkedNodes([]);
      setDraftRelIds([]);
      setDraftSelection("");
      setDraftExtractMode(null);
      setComposing(false);
      onSelectQuestion(questionId);
    }
  }

  return (
    <aside
      data-tour-questions
      aria-label="Questions ledger"
      className="flex h-full min-h-0 flex-col border-r border-line bg-surface max-[881px]:border-r-0 max-[881px]:border-b"
    >
      {/* Header */}
      <div className="flex flex-none items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <CircleHelpIcon size={17} aria-hidden="true" className="flex-none text-accent" />
          <h2 className="m-0 truncate font-serif text-[16px] font-semibold tracking-[-0.02em] text-ink">
            Questions
          </h2>
          {unanswered.length > 0 && (
            <span className="rounded-full bg-warning/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-warning tabular-nums">
              {unanswered.length}
            </span>
          )}
        </div>
        <div className="flex flex-none items-center gap-0.5">
          <IconButton
            icon={sortOrder === "oldest" ? ChevronUpIcon : ChevronDownIcon}
            label={
              sortOrder === "oldest"
                ? "Oldest first (switch to newest first)"
                : "Newest first (switch to oldest first)"
            }
            variant="ghost"
            size="sm"
            onClick={() => setSortOrder((s) => (s === "oldest" ? "newest" : "oldest"))}
          />
          {canEdit && (
            <IconButton
              icon={PlusIcon}
              data-tour-new-question
              label="New question"
              variant="ghost"
              size="sm"
              pressed={composing}
              disabled={busy}
              onClick={() => {
                setComposing((v) => !v);
                setDraftSelection("");
                setDraftExtractMode(null);
              }}
            />
          )}
          <IconButton
            icon={ChevronLeftIcon}
            label="Hide questions"
            variant="ghost"
            size="sm"
            onClick={onClose}
          />
        </div>
      </div>

      {/* Body */}
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto px-3 py-3 wrap-anywhere">
        {/* New Question Composer */}
        <AnimatePresence initial={false}>
          {composing && canEdit && (
            <motion.div
              key="composer"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: fluid }}
              className="mb-3 overflow-hidden"
            >
              <div className="rounded-card border border-accent/35 bg-canvas/70 p-2.5">
                <textarea
                  autoFocus
                  data-tour-composer
                  aria-label="New question"
                  className={textareaClass}
                  rows={3}
                  value={draftPrompt}
                  onChange={(e) => setDraftPrompt(e.target.value)}
                  onSelect={(e) => {
                    const phrase = readTextareaSelection(e.currentTarget);
                    if (phrase && phrase.length <= 80) {
                      setDraftSelection(phrase);
                      setDraftExtractMode(null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      e.preventDefault();
                      void handleCreateQuestion();
                    }
                  }}
                  placeholder="Ask a question… highlight any word to turn it into a node or link"
                />

                <AnimatePresence>
                  {draftSelection && (
                    <ExtractionPanel
                      phrase={draftSelection}
                      mode={draftExtractMode}
                      onChangeMode={setDraftExtractMode}
                      onDismiss={() => {
                        setDraftSelection("");
                        setDraftExtractMode(null);
                      }}
                      model={model}
                      affiliatedIds={draftAffiliatedIds}
                      busy={busy}
                      onCreateNode={async (input) => {
                        const res = await onCreateNodeFromQuestion({
                          ...input,
                          linkedNodeIds: draftAffiliatedIds,
                        });
                        if (res.ok && res.nodeId) {
                          setDraftManualNodes((prev) => [...new Set([...prev, res.nodeId!])]);
                          setDraftUnlinkedNodes((prev) => prev.filter((id) => id !== res.nodeId));
                        }
                        return res;
                      }}
                      onCreateRelationship={async (input) => {
                        const res = await onCreateRelationshipFromQuestion(input);
                        if (res.ok) {
                          if (res.relationshipId) {
                            setDraftRelIds((prev) => [...new Set([...prev, res.relationshipId!])]);
                          }
                          setDraftManualNodes((prev) => [
                            ...new Set([...prev, input.from, input.to]),
                          ]);
                          setDraftUnlinkedNodes((prev) =>
                            prev.filter((id) => id !== input.from && id !== input.to),
                          );
                        }
                        return res;
                      }}
                    />
                  )}
                </AnimatePresence>

                {draftAffiliatedIds.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {draftAffiliatedIds.map((id) => {
                      const entity = model.entityById.get(id);
                      if (!entity) return null;
                      return (
                        <NodeChip
                          key={id}
                          entity={entity}
                          canEdit={canEdit}
                          onJump={() => onJumpToEntity(id)}
                          onUnlink={() => {
                            setDraftManualNodes((prev) => prev.filter((x) => x !== id));
                            setDraftUnlinkedNodes((prev) => [...new Set([...prev, id])]);
                          }}
                        />
                      );
                    })}
                  </div>
                )}

                <div className="mt-2.5 flex items-center justify-end gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setComposing(false);
                      setDraftSelection("");
                      setDraftExtractMode(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="solid"
                    icon={CheckIcon}
                    data-tour-create-question={!!draftPrompt.trim() || undefined}
                    disabled={!draftPrompt.trim() || savingDraft || busy}
                    onClick={() => void handleCreateQuestion()}
                  >
                    {savingDraft ? "Saving…" : "Add question"}
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {model.questions.length === 0 && !composing && (
          <div className="flex flex-col items-center gap-3 px-2 py-8 text-center text-muted">
            <CircleHelpIcon size={28} aria-hidden="true" className="opacity-45" />
            <p className="m-0 text-sm">No questions yet.</p>
            {canEdit && (
              <Button
                size="sm"
                variant="outline"
                icon={PlusIcon}
                disabled={busy}
                onClick={() => setComposing(true)}
              >
                New question
              </Button>
            )}
          </div>
        )}

        {/* Unanswered Group */}
        {(unanswered.length > 0 || answered.length > 0) && (
          <div className="flex flex-col gap-3">
            <Disclosure
              open={showUnanswered}
              onOpenChange={setShowUnanswered}
              title={
                <span className="flex items-center gap-2 font-sans text-xs font-semibold tracking-[0.04em] text-muted uppercase">
                  <span className="size-2 rounded-full bg-warning" aria-hidden="true" />
                  <span>Unanswered</span>
                  <span className="font-mono text-[11px] font-normal tabular-nums">
                    {unanswered.length}
                  </span>
                </span>
              }
              headerClassName="px-1 py-1.5 hover:bg-transparent hover:text-ink"
              contentClassName="flex flex-col gap-2 pt-1.5"
            >
              {unanswered.length === 0 ? (
                <p className="m-0 px-1 py-1 text-xs text-muted">All caught up.</p>
              ) : (
                unanswered.map((q) => (
                  <QuestionItem
                    key={q.id}
                    question={q}
                    selected={selectedQuestionId === q.id}
                    onToggleSelect={() =>
                      onSelectQuestion(selectedQuestionId === q.id ? "" : q.id)
                    }
                    model={model}
                    bundle={bundle}
                    entities={entities}
                    validIds={validIds}
                    canEdit={canEdit}
                    busy={busy}
                    confirm={confirm}
                    onJumpToEntity={onJumpToEntity}
                    onEditEntity={onEditEntity}
                    onCreateNodeFromQuestion={onCreateNodeFromQuestion}
                    onCreateRelationshipFromQuestion={onCreateRelationshipFromQuestion}
                    onSaveBundle={onSaveBundle}
                    onDeleted={() => {
                      if (selectedQuestionId === q.id) onSelectQuestion("");
                    }}
                  />
                ))
              )}
            </Disclosure>

            <Disclosure
              open={showAnswered}
              onOpenChange={setShowAnswered}
              title={
                <span className="flex items-center gap-2 font-sans text-xs font-semibold tracking-[0.04em] text-muted uppercase">
                  <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
                  <span>Answered</span>
                  <span className="font-mono text-[11px] font-normal tabular-nums">
                    {answered.length}
                  </span>
                </span>
              }
              headerClassName="border-t border-line px-1 pt-3 pb-1.5 hover:bg-transparent hover:text-ink"
              contentClassName="flex flex-col gap-2 pt-1.5"
            >
              {answered.length === 0 ? (
                <p className="m-0 px-1 py-1 text-xs text-muted">None answered yet.</p>
              ) : (
                answered.map((q) => (
                  <QuestionItem
                    key={q.id}
                    question={q}
                    selected={selectedQuestionId === q.id}
                    onToggleSelect={() =>
                      onSelectQuestion(selectedQuestionId === q.id ? "" : q.id)
                    }
                    model={model}
                    bundle={bundle}
                    entities={entities}
                    validIds={validIds}
                    canEdit={canEdit}
                    busy={busy}
                    confirm={confirm}
                    onJumpToEntity={onJumpToEntity}
                    onEditEntity={onEditEntity}
                    onCreateNodeFromQuestion={onCreateNodeFromQuestion}
                    onCreateRelationshipFromQuestion={onCreateRelationshipFromQuestion}
                    onSaveBundle={onSaveBundle}
                    onDeleted={() => {
                      if (selectedQuestionId === q.id) onSelectQuestion("");
                    }}
                  />
                ))
              )}
            </Disclosure>
          </div>
        )}
      </div>
    </aside>
  );
}

function QuestionItem({
  question,
  selected,
  onToggleSelect,
  model,
  bundle,
  entities,
  validIds,
  canEdit,
  busy,
  confirm,
  onJumpToEntity,
  onEditEntity,
  onCreateNodeFromQuestion,
  onCreateRelationshipFromQuestion,
  onSaveBundle,
  onDeleted,
}: {
  question: Question;
  selected: boolean;
  onToggleSelect: () => void;
  model: GraphModel;
  bundle: DatasetBundle;
  entities: QuestionMatcher;
  validIds: ReadonlySet<string>;
  canEdit: boolean;
  busy: boolean;
  confirm: ReturnType<typeof useConfirm>;
  onJumpToEntity: (entityId: string) => void;
  onEditEntity: (entityId: string) => void;
  onCreateNodeFromQuestion: QuestionsPaneProps["onCreateNodeFromQuestion"];
  onCreateRelationshipFromQuestion: QuestionsPaneProps["onCreateRelationshipFromQuestion"];
  onSaveBundle: QuestionsPaneProps["onSaveBundle"];
  onDeleted: () => void;
}) {
  const answered = isQuestionAnswered(question);
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [promptDraft, setPromptDraft] = useState(question.prompt);
  const [editingAnswer, setEditingAnswer] = useState(!answered);
  const [answerDraft, setAnswerDraft] = useState(question.answer ?? "");
  const [quickDefs, setQuickDefs] = useState<Record<string, string>>({});
  const [selectedPhrase, setSelectedPhrase] = useState("");
  const [extractMode, setExtractMode] = useState<ExtractMode>(null);
  const [addingLink, setAddingLink] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPromptDraft(question.prompt);
  }, [question.prompt]);

  useEffect(() => {
    setAnswerDraft(question.answer ?? "");
    setEditingAnswer(!isQuestionAnswered(question));
  }, [question.id, question.answer]);

  const excludedSet = useMemo(
    () => new Set(question.unlinkedNodeIds ?? []),
    [question.unlinkedNodeIds],
  );

  // Live affiliated node IDs while editing answer or prompt
  const liveNodeIds = useMemo(
    () =>
      computeAffiliatedNodeIds({
        prompt: editingPrompt ? promptDraft : question.prompt,
        answer: editingAnswer ? answerDraft : question.answer,
        manualNodeIds: question.nodeIds,
        unlinkedNodeIds: question.unlinkedNodeIds ?? [],
        entities,
        validIds,
      }),
    [
      editingPrompt,
      promptDraft,
      question.prompt,
      editingAnswer,
      answerDraft,
      question.answer,
      question.nodeIds,
      question.unlinkedNodeIds,
      entities,
      validIds,
    ],
  );

  const unresolvedLinked = useMemo(
    () =>
      liveNodeIds
        .map((id) => model.entityById.get(id))
        .filter((e): e is GraphEntity => !!e && isUnresolvedNode(e)),
    [liveNodeIds, model.entityById],
  );

  const linkedRelationships = useMemo(() => {
    const keySet = new Set(question.relationshipIds ?? []);
    const nodeSet = new Set(liveNodeIds);
    return model.relationships.filter(
      (r) =>
        keySet.has(relationshipKey(r)) ||
        (nodeSet.has(r.from) && nodeSet.has(r.to)),
    );
  }, [model.relationships, question.relationshipIds, liveNodeIds]);

  const linkableOptions = useMemo<SelectItems>(() => {
    const linkedSet = new Set(liveNodeIds);
    return [...model.entityById.values()]
      .filter((e) => !linkedSet.has(e.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => ({ value: e.id, label: e.name }));
  }, [liveNodeIds, model.entityById]);

  async function handleSavePrompt() {
    if (!promptDraft.trim() || saving || busy) return;
    setSaving(true);
    const next = updateQuestionInBundle(bundle, question.id, {
      prompt: promptDraft,
    });
    const res = await onSaveBundle(next);
    setSaving(false);
    if (res.ok) setEditingPrompt(false);
  }

  async function handleSaveAnswer() {
    if (!answerDraft.trim() || saving || busy) return;
    setSaving(true);
    let next = updateQuestionInBundle(bundle, question.id, {
      answer: answerDraft,
    });
    for (const [conceptId, def] of Object.entries(quickDefs)) {
      if (def.trim()) {
        next = updateConceptDefinitionInBundle(next, conceptId, def);
      }
    }
    const res = await onSaveBundle(next);
    setSaving(false);
    if (res.ok) {
      setQuickDefs({});
      setEditingAnswer(false);
      setSelectedPhrase("");
      setExtractMode(null);
    }
  }

  async function handleSaveQuickDefsOnly() {
    const nonEmpty = unresolvedLinked.filter(entity => quickDefs[entity.id]?.trim());
    if (!nonEmpty.length || saving || busy) return;
    setSaving(true);
    let next = bundle;
    for (const { id } of nonEmpty) {
      next = updateConceptDefinitionInBundle(next, id, quickDefs[id]);
    }
    const res = await onSaveBundle(next);
    setSaving(false);
    if (res.ok) setQuickDefs({});
  }

  async function handleReopen() {
    if (saving || busy) return;
    setSaving(true);
    const next = updateQuestionInBundle(bundle, question.id, { answer: "" });
    const res = await onSaveBundle(next);
    setSaving(false);
    if (res.ok) setEditingAnswer(true);
  }

  async function handleDelete() {
    if (saving || busy) return;
    const ok = await confirm({
      title: "Delete this question?",
      message: "Nodes and relationships on the map will stay.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    setSaving(true);
    const res = await onSaveBundle(deleteQuestionFromBundle(bundle, question.id));
    setSaving(false);
    if (res.ok) onDeleted();
  }

  return (
    <div
      data-selected-question={selected || undefined}
      className={cn(
        "rounded-card border transition",
        selected
          ? "border-accent/55 bg-canvas/85 shadow-raised"
          : "border-line bg-surface hover:border-accent/35",
      )}
    >
      {/* Keep selectable text and links outside the disclosure button. */}
      {selected && (
        <div className="px-3 pt-2.5">
          {editingPrompt && canEdit ? (
            <div className="flex flex-col gap-1.5">
              <textarea
                aria-label="Edit question text"
                className={textareaClass}
                rows={2}
                value={promptDraft}
                onChange={(e) => setPromptDraft(e.target.value)}
                onSelect={(e) => {
                  const phrase = readTextareaSelection(e.currentTarget);
                  if (phrase && phrase.length <= 80) {
                    setSelectedPhrase(phrase);
                    setExtractMode(null);
                  }
                }}
              />
              <div className="flex justify-end gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setPromptDraft(question.prompt);
                    setEditingPrompt(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="solid"
                  icon={CheckIcon}
                  disabled={!promptDraft.trim() || saving || busy}
                  onClick={() => void handleSavePrompt()}
                >
                  Save
                </Button>
              </div>
            </div>
          ) : (
            <AnnotatedText
              prompt
              text={question.prompt}
              entities={entities}
              excludedIds={excludedSet}
              entityById={model.entityById}
              onJumpToEntity={onJumpToEntity}
              onSelectPhrase={
                canEdit
                  ? (phrase) => {
                      setSelectedPhrase(phrase);
                      setExtractMode(null);
                    }
                  : undefined
              }
              className="font-serif text-[14.5px] leading-[1.38] font-medium text-ink"
            />
          )}
        </div>
      )}
      <button
        type="button"
        data-tour-prompt
        aria-expanded={selected}
        aria-label={selected ? "Collapse question" : undefined}
        onClick={onToggleSelect}
        className={cn(
          "flex w-full cursor-pointer flex-col gap-1.5 rounded-card bg-transparent px-3 pb-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent",
          selected ? "pt-1.5" : "pt-2.5",
        )}
      >
        {!selected && (
          <span className="font-serif text-[14.5px] leading-[1.38] font-medium text-ink">
            {question.prompt}
          </span>
        )}
        <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-muted">
          <span
            aria-hidden="true"
            className={cn(
              "size-2 flex-none rounded-full",
              answered
                ? "bg-[#16d85a] shadow-[0_0_6px_rgba(22,216,90,0.65)] dark:bg-[#39ff7a] dark:shadow-[0_0_8px_#39ff7a]"
                : "bg-warning",
            )}
          />
          <time dateTime={question.createdAt}>{formatTimestamp(question.createdAt)}</time>
          {question.nodeIds.length > 0 && (
            <span>· {question.nodeIds.length} {question.nodeIds.length === 1 ? "node" : "nodes"}</span>
          )}
          {selected && <ChevronUpIcon size={15} className="ml-auto" aria-hidden="true" />}
        </span>
      </button>

      {/* Expanded workspace */}
      <AnimatePresence initial={false}>
        {selected && (
          <motion.div
            key="detail"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: fluid }}
            className="overflow-hidden"
          >
            <div className="border-t border-line px-3 pt-2.5 pb-3">
              {/* Action bar */}
              {canEdit && (
                <div className="mb-2 flex items-center justify-between gap-1">
                  <span className="font-mono text-[11px] text-muted">
                    {answered && question.answeredAt
                      ? `Answered ${formatTimestamp(question.answeredAt)}`
                      : "Highlight words to extract"}
                  </span>
                  <div className="flex items-center gap-0.5">
                    <IconButton
                      icon={SquarePenIcon}
                      label="Edit question"
                      variant="ghost"
                      size="sm"
                      pressed={editingPrompt}
                      disabled={busy || saving}
                      onClick={() => setEditingPrompt((v) => !v)}
                    />
                    {answered && (
                      <IconButton
                        icon={RotateCcwIcon}
                        label="Mark unanswered"
                        variant="ghost"
                        size="sm"
                        disabled={busy || saving}
                        onClick={() => void handleReopen()}
                      />
                    )}
                    <IconButton
                      icon={TrashIcon}
                      label="Delete question"
                      variant="ghost"
                      size="sm"
                      disabled={busy || saving}
                      className="enabled:hover:bg-danger-soft/10 enabled:hover:text-danger-soft"
                      onClick={() => void handleDelete()}
                    />
                  </div>
                </div>
              )}

              {/* Linked nodes */}
              <div data-tour-linked className="mb-2.5 flex flex-wrap items-center gap-1">
                {liveNodeIds.map((id) => {
                  const entity = model.entityById.get(id);
                  if (!entity) return null;
                  return (
                    <NodeChip
                      key={id}
                      entity={entity}
                      canEdit={canEdit}
                      onJump={() => onJumpToEntity(id)}
                      onUnlink={() => {
                        void onSaveBundle(
                          unlinkNodeFromQuestionInBundle(bundle, question.id, id),
                        );
                      }}
                    />
                  );
                })}
                {canEdit && linkableOptions.length > 0 && (
                  <div className="w-36">
                    <Select
                      aria-label="Link existing node"
                      placeholder="+ Link node"
                      value=""
                      size="sm"
                      onChange={(id) => {
                        if (!id) return;
                        void onSaveBundle(
                          attachNodeToQuestionInBundle(bundle, question.id, id),
                        );
                      }}
                      options={linkableOptions}
                    />
                  </div>
                )}
              </div>

              {/* Extraction bar for highlighted text in prompt or answer */}
              <AnimatePresence>
                {selectedPhrase && canEdit && (
                  <ExtractionPanel
                    phrase={selectedPhrase}
                    mode={extractMode}
                    onChangeMode={setExtractMode}
                    onDismiss={() => {
                      setSelectedPhrase("");
                      setExtractMode(null);
                    }}
                    model={model}
                    affiliatedIds={liveNodeIds}
                    busy={busy}
                    onCreateNode={async (input) =>
                      onCreateNodeFromQuestion({
                        ...input,
                        questionId: question.id,
                        linkedNodeIds: liveNodeIds,
                      })
                    }
                    onCreateRelationship={async (input) =>
                      onCreateRelationshipFromQuestion({
                        ...input,
                        questionId: question.id,
                      })
                    }
                  />
                )}
              </AnimatePresence>

              {/* Answer display or Answer editor */}
              <div className="mt-3 border-t border-line pt-2.5">
                {answered && !editingAnswer ? (
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold tracking-[0.04em] text-accent uppercase">
                        Answer
                      </span>
                      {canEdit && (
                        <IconButton
                          icon={SquarePenIcon}
                          label="Edit answer"
                          variant="ghost"
                          size="sm"
                          disabled={busy || saving}
                          onClick={() => setEditingAnswer(true)}
                        />
                      )}
                    </div>
                    <AnnotatedText
                      text={question.answer ?? ""}
                      entities={entities}
                      excludedIds={excludedSet}
                      entityById={model.entityById}
                      onJumpToEntity={onJumpToEntity}
                      onSelectPhrase={
                        canEdit
                          ? (phrase) => {
                              setSelectedPhrase(phrase);
                              setExtractMode(null);
                            }
                          : undefined
                      }
                      className="font-serif text-[14.5px] leading-[1.58] text-ink"
                    />
                  </div>
                ) : canEdit ? (
                  <div className="flex flex-col gap-2">
                    <span className="font-mono text-[11px] font-semibold tracking-[0.04em] text-muted uppercase">
                      Answer
                    </span>
                    <textarea
                      data-tour-answer
                      aria-label="Answer"
                      className={textareaClass}
                      rows={3}
                      value={answerDraft}
                      onChange={(e) => setAnswerDraft(e.target.value)}
                      onSelect={(e) => {
                        const phrase = readTextareaSelection(e.currentTarget);
                        if (phrase && phrase.length <= 80) {
                          setSelectedPhrase(phrase);
                          setExtractMode(null);
                        }
                      }}
                      placeholder="Write the answer… highlight any word to turn it into a node or link"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      {answered && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setAnswerDraft(question.answer ?? "");
                            setEditingAnswer(false);
                          }}
                        >
                          Cancel
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="solid"
                        icon={CheckIcon}
                        data-tour-mark-answered={!!answerDraft.trim() || undefined}
                        disabled={!answerDraft.trim() || saving || busy}
                        onClick={() => void handleSaveAnswer()}
                      >
                        {saving
                          ? "Saving…"
                          : answered
                            ? "Save answer"
                            : "Mark answered"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="m-0 text-xs text-muted">Unanswered.</p>
                )}
              </div>

              {/* Quick-fill unresolved linked nodes */}
              {canEdit && unresolvedLinked.length > 0 && (
                <div data-tour-definitions className="mt-3 border-t border-line pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold tracking-[0.04em] text-warning uppercase">
                      Undefined nodes ({unresolvedLinked.length})
                    </span>
                    {unresolvedLinked.some(entity => quickDefs[entity.id]?.trim()) && (
                      <Button
                        size="sm"
                        variant="solid"
                        icon={CheckIcon}
                        disabled={saving || busy}
                        data-tour-save-definitions
                        aria-label="Save definitions"
                        onClick={() => void handleSaveQuickDefsOnly()}
                      >
                        Save
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    {unresolvedLinked.map((entity) => (
                      <div
                        key={entity.id}
                        className="rounded-control border border-dashed border-warning/50 bg-surface p-2"
                      >
                        <div className="mb-1 flex items-center justify-between gap-1">
                          <span className="truncate font-sans text-xs font-semibold text-ink">
                            {entity.name}
                          </span>
                          <IconButton
                            icon={ArrowRightIcon}
                            label={`Edit ${entity.name} in details panel`}
                            variant="ghost"
                            size="sm"
                            onClick={() => onEditEntity(entity.id)}
                          />
                        </div>
                        <textarea
                          data-tour-definition
                          aria-label={`Definition for ${entity.name}`}
                          disabled={saving || busy}
                          className={textareaClass}
                          rows={2}
                          value={quickDefs[entity.id] ?? ""}
                          onChange={(e) =>
                            setQuickDefs((prev) => ({
                              ...prev,
                              [entity.id]: e.target.value,
                            }))
                          }
                          placeholder={`Define ${entity.name}…`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Relationships */}
              <div className="mt-3 border-t border-line pt-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold tracking-[0.04em] text-muted uppercase">
                    Links ({linkedRelationships.length})
                  </span>
                  {canEdit && model.entityById.size >= 2 && (
                    <IconButton
                      icon={Link2Icon}
                      data-tour-link
                      label="Add link"
                      variant="ghost"
                      size="sm"
                      pressed={addingLink}
                      disabled={busy}
                      onClick={() => setAddingLink((v) => !v)}
                    />
                  )}
                </div>

                {linkedRelationships.length > 0 && (
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {linkedRelationships.map((rel, idx) => {
                      const fromName = model.entityById.get(rel.from)?.name ?? rel.from;
                      const toName = model.entityById.get(rel.to)?.name ?? rel.to;
                      return (
                        <li
                          key={rel.id ?? `${rel.from}-${rel.to}-${idx}`}
                          className="flex flex-wrap items-center gap-1 rounded-control bg-surface px-2 py-1 text-xs text-ink"
                        >
                          <button
                            type="button"
                            onClick={() => onJumpToEntity(rel.from)}
                            className="cursor-pointer bg-transparent p-0 font-semibold text-ink hover:text-accent"
                          >
                            {fromName}
                          </button>
                          <span className="text-accent">
                            {directionArrow(rel.direction)} {rel.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => onJumpToEntity(rel.to)}
                            className="cursor-pointer bg-transparent p-0 font-semibold text-ink hover:text-accent"
                          >
                            {toName}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <AnimatePresence>
                  {addingLink && canEdit && (
                    <InlineRelationshipAdder
                      model={model}
                      affiliatedIds={liveNodeIds}
                      busy={busy}
                      onCancel={() => setAddingLink(false)}
                      onSubmit={async (input) => {
                        const res = await onCreateRelationshipFromQuestion({
                          ...input,
                          questionId: question.id,
                        });
                        if (res.ok) setAddingLink(false);
                        return res;
                      }}
                    />
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function InlineRelationshipAdder({
  model,
  affiliatedIds,
  initialLabel = "",
  submitLabel = "Add link",
  busy,
  onCancel,
  onSubmit,
}: {
  model: GraphModel;
  affiliatedIds: string[];
  initialLabel?: string;
  submitLabel?: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (input: {
    from: string;
    to: string;
    direction: Direction;
    label: string;
    explanation: string;
  }) => Promise<{ ok: boolean; errors?: string[] }>;
}) {
  const [fromId, setFromId] = useState(affiliatedIds[0] ?? model.concepts[0]?.id ?? "");
  const [toId, setToId] = useState(
    affiliatedIds[1] ??
      model.concepts.find((c) => c.id !== (affiliatedIds[0] ?? model.concepts[0]?.id))?.id ??
      "",
  );
  const [label, setLabel] = useState(initialLabel);
  const [direction, setDirection] = useState<Direction>("one");
  const [explanation, setExplanation] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setLabel(initialLabel);
  }, [initialLabel]);

  useEffect(() => {
    if (affiliatedIds.length >= 1 && !fromId) setFromId(affiliatedIds[0]!);
    if (affiliatedIds.length >= 2 && (!toId || toId === fromId)) {
      const other = affiliatedIds.find((id) => id !== (fromId || affiliatedIds[0]));
      if (other) setToId(other);
    }
  }, [affiliatedIds, fromId, toId]);

  const endpointOptions = useMemo<SelectItems>(() => {
    const affiliatedSet = new Set(affiliatedIds);
    const inQuestion = affiliatedIds
      .map((id) => model.entityById.get(id))
      .filter((e): e is GraphEntity => !!e)
      .map((e) => ({ value: e.id, label: e.name }));
    const others = [...model.entityById.values()]
      .filter((e) => !affiliatedSet.has(e.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => ({ value: e.id, label: e.name }));

    const groups: SelectItems = [];
    if (inQuestion.length) groups.push({ label: "In this Q&A", options: inQuestion });
    if (others.length) groups.push({ label: "All map nodes", options: others });
    return groups;
  }, [affiliatedIds, model.entityById]);

  async function submit() {
    if (!label.trim() || !fromId || !toId || saving || busy) return;
    if (fromId === toId) {
      setError("Pick two different nodes.");
      return;
    }
    setError("");
    setSaving(true);
    const res = await onSubmit({
      from: fromId,
      to: toId,
      direction,
      label: label.trim(),
      explanation: explanation.trim(),
    });
    setSaving(false);
    if (!res.ok) setError(res.errors?.join(" ") || "Could not create link.");
  }

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.18, ease: fluid }}
      className="mt-2 overflow-hidden"
    >
      <div className="flex flex-col gap-2 rounded-control border border-line bg-surface p-2">
        <div className="grid grid-cols-2 gap-1.5">
          <Select
            aria-label="From node"
            placeholder="From…"
            value={fromId}
            onChange={setFromId}
            size="sm"
            options={endpointOptions}
          />
          <Select
            aria-label="To node"
            placeholder="To…"
            value={toId}
            onChange={setToId}
            size="sm"
            options={endpointOptions}
          />
        </div>
        <input
          aria-label="Relationship label"
          className={fieldClass}
          maxLength={48}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label (required, e.g. quantizes)"
        />
        <div className="flex rounded-control border border-line bg-canvas p-0.5" role="group" aria-label="Direction">
          {(
            [
              { value: "one", icon: ArrowRightIcon, label: "One way" },
              { value: "both", icon: ChevronsLeftRightIcon, label: "Two ways" },
              { value: "none", icon: Link2Icon, label: "Association" },
            ] as const
          ).map((opt) => (
            <Tooltip key={opt.value} content={opt.label} describe={false}>
              <button
                type="button"
                aria-label={opt.label}
                aria-pressed={direction === opt.value}
                onClick={() => setDirection(opt.value)}
                className={cn(
                  "grid flex-1 cursor-pointer place-items-center rounded-[4px] py-1 transition",
                  direction === opt.value
                    ? "bg-accent text-on-accent"
                    : "text-muted hover:text-ink",
                )}
              >
                <opt.icon size={14} aria-hidden="true" />
              </button>
            </Tooltip>
          ))}
        </div>
        <textarea
          aria-label="Explanation (optional)"
          className={textareaClass}
          rows={2}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="Optional explanation…"
        />
        {error && <p className="m-0 text-xs text-danger-soft">{error}</p>}
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="solid"
            icon={Link2Icon}
            disabled={!label.trim() || !fromId || !toId || saving || busy}
            onClick={() => void submit()}
          >
            {saving ? "Linking…" : submitLabel}
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
