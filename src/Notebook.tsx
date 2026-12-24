import { formatTimestamp } from "./lib/dates";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { GraphEntity, GraphModel } from "./engine/graphModel";
import { isQuestionAnswered, type Question } from "./schema";
import { ArrowRightIcon } from "./components/icons/arrow-right";
import { CircleHelpIcon } from "./components/icons/circle-help";
import { FileTextIcon } from "./components/icons/file-text";
import { LayersIcon } from "./components/icons/layers";
import { SearchIcon } from "./components/icons/search";
import { XIcon } from "./components/icons/x";
import type { AnimatedIcon, AnimatedIconHandle } from "./components/icons/types";
import { IconButton } from "./components/ui/IconButton";
import { Select } from "./components/ui/Select";
import { Tooltip } from "./components/ui/Tooltip";
import { cn } from "./lib/cn";

export type NotebookEntry =
  | {
      kind: "question";
      question: Question;
      entities: GraphEntity[];
      primaryName: string;
      createdAt: string;
      timeMs: number;
    }
  | {
      kind: "qa";
      entity: GraphEntity;
      index: number;
      prompt: string;
      answer: string;
      createdAt?: string;
      timeMs: number;
    }
  | {
      kind: "note";
      entity: GraphEntity;
      index: number;
      text: string;
      createdAt?: string;
      timeMs: number;
    };

type Filter = "all" | "qa" | "note";
type Sort = "newest" | "oldest" | "name";

const fluid = [0.22, 1, 0.36, 1] as const;

// One segment of the type filter: an animated icon and its count, named by a tooltip.
function FilterPill({
  active,
  onSelect,
  icon: Icon,
  label,
  count,
}: {
  active: boolean;
  onSelect: () => void;
  icon: AnimatedIcon;
  label: string;
  count: number;
}) {
  const iconRef = useRef<AnimatedIconHandle>(null);
  return (
    <Tooltip content={label} describe={false}>
      <button
        type="button"
        aria-pressed={active}
        aria-label={`${label} (${count})`}
        onClick={onSelect}
        onPointerEnter={() => iconRef.current?.startAnimation()}
        onPointerLeave={() => iconRef.current?.stopAnimation()}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) iconRef.current?.startAnimation();
        }}
        onBlur={() => iconRef.current?.stopAnimation()}
        className={cn(
          "relative flex h-[30px] cursor-pointer items-center gap-1.5 rounded-[7px] bg-transparent px-2.5 font-sans text-sm text-muted tabular-nums transition",
          "hover:bg-transparent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          active && "font-semibold text-on-accent hover:text-on-accent",
        )}
      >
        {active && (
          <motion.span
            layoutId="notebook-filter"
            aria-hidden="true"
            transition={{ duration: 0.25, ease: fluid }}
            className="absolute inset-0 rounded-[7px] bg-accent"
          />
        )}
        <Icon ref={iconRef} size={16} aria-hidden="true" className="pointer-events-none relative" />
        <span className="relative">{count}</span>
      </button>
    </Tooltip>
  );
}

export function Notebook({
  model,
  onJumpToEntity,
  onJumpToQuestion,
}: {
  model: GraphModel;
  onJumpToEntity: (entityId: string) => void;
  onJumpToQuestion?: (questionId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sortBy, setSortBy] = useState<Sort>("newest");

  const entries = useMemo(() => {
    const all: NotebookEntry[] = [];
    for (const question of model.questions) {
      const entities = question.nodeIds
        .map((id) => model.entityById.get(id))
        .filter((e): e is GraphEntity => !!e);
      const ms = Date.parse(question.createdAt);
      all.push({
        kind: "question",
        question,
        entities,
        primaryName: entities[0]?.name ?? question.prompt,
        createdAt: question.createdAt,
        timeMs: Number.isNaN(ms) ? 0 : ms,
      });
    }
    for (const entity of model.entityById.values()) {
      entity.qa.forEach((item, index) => {
        const ms = item.createdAt ? Date.parse(item.createdAt) : 0;
        all.push({
          kind: "qa",
          entity,
          index,
          prompt: item.prompt,
          answer: item.answer,
          createdAt: item.createdAt,
          timeMs: Number.isNaN(ms) ? 0 : ms,
        });
      });
      entity.notes.forEach((note, index) => {
        const ms = note.createdAt ? Date.parse(note.createdAt) : 0;
        all.push({
          kind: "note",
          entity,
          index,
          text: note.text,
          createdAt: note.createdAt,
          timeMs: Number.isNaN(ms) ? 0 : ms,
        });
      });
    }
    return all;
  }, [model]);

  const sorted = useMemo(() => {
    const entryName = (e: NotebookEntry) =>
      e.kind === "question" ? e.primaryName : e.entity.name;

    return [...entries].sort((a, b) => {
      if (sortBy === "newest") {
        return b.timeMs - a.timeMs || entryName(a).localeCompare(entryName(b));
      }
      if (sortBy === "oldest") {
        return a.timeMs - b.timeMs || entryName(a).localeCompare(entryName(b));
      }
      return entryName(a).localeCompare(entryName(b)) || b.timeMs - a.timeMs;
    });
  }, [entries, sortBy]);

  const searchText = useMemo(() => new Map(entries.map(e => {
    const haystack =
      e.kind === "question"
        ? `${e.entities.map((ent) => ent.name).join(" ")} ${e.question.prompt} ${e.question.answer ?? ""}`
        : e.kind === "qa"
          ? `${e.entity.name} ${e.entity.groupName} ${e.prompt} ${e.answer}`
          : `${e.entity.name} ${e.entity.groupName} ${e.text}`;
    return [e, haystack.toLowerCase()] as const;
  })), [entries]);

  const matching = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? sorted.filter(e => searchText.get(e)!.includes(q)) : sorted;
  }, [sorted, query, searchText]);
  const counts = useMemo(() => {
    const note = matching.reduce((n, e) => n + Number(e.kind === "note"), 0);
    return { total: matching.length, note, qa: matching.length - note };
  }, [matching]);
  const visible = useMemo(() => filter === "all" ? matching : matching.filter(
    e => filter === "note" ? e.kind === "note" : e.kind !== "note",
  ), [matching, filter]);

  const searchIcon = useRef<AnimatedIconHandle>(null);

  let empty: ReactNode = null;
  if (visible.length === 0) {
    empty = entries.length === 0 ? "No Q&As or notes yet."
      : query.trim() ? "No matching " + (filter === "note" ? "notes." : filter === "qa" ? "Q&As." : "entries.")
      : filter === "note" ? "No notes yet." : "No Q&As yet.";
  }

  return (
    <section className="mx-auto max-w-[1120px] wrap-anywhere">
      <div className="mb-6 flex flex-col gap-4">
        <div>
          <h2 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.035em]">
            Q&amp;A + Notes
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
          <label
            className="group flex min-w-[200px] flex-[1_1_260px] cursor-text items-center gap-2 rounded-card border border-line bg-surface px-3.5 text-muted transition focus-within:border-[color-mix(in_srgb,var(--mint)_45%,var(--line))] focus-within:text-accent hover:border-[color-mix(in_srgb,var(--mint)_45%,var(--line))]"
            onPointerEnter={() => searchIcon.current?.startAnimation()}
            onPointerLeave={() => searchIcon.current?.stopAnimation()}
          >
            <SearchIcon ref={searchIcon} size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Filter Q&As and notes"
              placeholder="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query) setQuery("");
              }}
              className="m-0 w-full min-w-0 cursor-text border-0 bg-transparent py-2.5 font-sans text-[15px] text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:appearance-none"
            />
            <AnimatePresence initial={false}>
              {query && (
                <motion.span
                  key="clear"
                  className="-mr-2 flex"
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.16, ease: fluid }}
                >
                  <IconButton
                    icon={XIcon}
                    label="Clear search"
                    variant="ghost"
                    size="sm"
                    onClick={() => setQuery("")}
                  />
                </motion.span>
              )}
            </AnimatePresence>
          </label>
          <div
            className="flex gap-1 rounded-card border border-line bg-surface p-[3px]"
            role="group"
            aria-label="Filter type"
          >
            <FilterPill
              active={filter === "all"}
              onSelect={() => setFilter("all")}
              icon={LayersIcon}
              label="All"
              count={counts.total}
            />
            <FilterPill
              active={filter === "qa"}
              onSelect={() => setFilter("qa")}
              icon={CircleHelpIcon}
              label="Q&As"
              count={counts.qa}
            />
            <FilterPill
              active={filter === "note"}
              onSelect={() => setFilter("note")}
              icon={FileTextIcon}
              label="Notes"
              count={counts.note}
            />
          </div>
          <Select<Sort>
            aria-label="Sort order"
            value={sortBy}
            onChange={setSortBy}
            size="lg"
            className="w-44 text-sm"
            options={[
              { value: "newest", label: "Newest first" },
              { value: "oldest", label: "Oldest first" },
              { value: "name", label: "Node A → Z" },
            ]}
          />
        </div>
      </div>

      <AnimatePresence initial={false} mode="popLayout">
        {empty ? (
          <motion.p
            role="status"
            key="empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: fluid }}
            className="m-0 max-w-none px-4 py-12 text-center text-[17px] text-muted"
          >
            {empty}
          </motion.p>
        ) : (
          visible.map((entry) => {
            if (entry.kind === "question") {
              const answered = isQuestionAnswered(entry.question);
              const accentColor = entry.entities[0]?.color ?? "var(--mint)";
              return (
                <motion.div
                  key={`question:${entry.question.id}`}
                  layout="position"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.22, ease: fluid }}
                  className="mb-3.5 rounded-[14px] border border-l-[3px] border-line border-l-(--card-accent) bg-surface px-5 py-4"
                  style={{ "--card-accent": accentColor } as React.CSSProperties}
                >
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.entities.length > 0 ? (
                        entry.entities.map((entity) => (
                          <Tooltip key={entity.id} content="Open in map" describe={false}>
                            <button
                              type="button"
                              onClick={() => onJumpToEntity(entity.id)}
                              className="group inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-transparent py-[3px] pr-2 pl-1.5 font-sans text-sm font-semibold text-ink transition hover:bg-accent/7 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              <i aria-hidden="true" className="size-[9px] flex-none rounded-full" style={{ background: entity.color }} />
                              <span>{entity.name}</span>
                              <ArrowRightIcon
                                size={13}
                                aria-hidden="true"
                                className="-ml-0.5 opacity-0 transition group-hover:ml-0 group-hover:opacity-100"
                              />
                            </button>
                          </Tooltip>
                        ))
                      ) : (
                        <span className="text-xs font-medium text-muted">Unlinked question</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs leading-[1.2] text-muted">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          answered
                            ? "bg-accent/12 text-accent"
                            : "bg-warning/15 text-warning",
                        )}
                      >
                        {answered ? "Answered" : "Open"}
                      </span>
                      <time dateTime={entry.createdAt}>{formatTimestamp(entry.createdAt)}</time>
                      {onJumpToQuestion && (
                        <IconButton
                          icon={ArrowRightIcon}
                          label="Open in Questions"
                          variant="ghost"
                          size="sm"
                          onClick={() => onJumpToQuestion(entry.question.id)}
                        />
                      )}
                    </div>
                  </div>
                  <h3 className="m-0 mb-1.5 font-serif text-[17px] leading-[1.4] font-semibold text-ink">
                    {entry.question.prompt}
                  </h3>
                  {answered ? (
                    <p className="m-0 max-w-none whitespace-pre-wrap font-serif text-[15px] leading-[1.62] text-ink">
                      {entry.question.answer}
                    </p>
                  ) : (
                    <p className="m-0 max-w-none font-sans text-sm text-muted">Unanswered</p>
                  )}
                </motion.div>
              );
            }

            return (
            <motion.div
              key={`${entry.entity.id}:${entry.kind}:${entry.index}`}
              layout="position"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.22, ease: fluid }}
              className="mb-3.5 rounded-[14px] border border-l-[3px] border-line border-l-(--card-accent) bg-surface px-5 py-4"
              style={{ "--card-accent": entry.entity.color } as React.CSSProperties}
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2">
                <Tooltip content="Open in map" describe={false}>
                  <button
                    type="button"
                    onClick={() => onJumpToEntity(entry.entity.id)}
                    className="group inline-flex cursor-pointer items-center gap-2 rounded-lg bg-transparent py-[3px] pr-2 pl-1 font-sans text-sm font-semibold text-ink transition hover:bg-accent/7 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <i aria-hidden="true" className="size-[9px] flex-none rounded-full bg-(--card-accent)" />
                    <span>{entry.entity.name}</span>
                    <span className="text-xs font-normal text-muted">
                      {entry.entity.kind === "group" ? "Group" : entry.entity.groupName}
                    </span>
                    <ArrowRightIcon
                      size={14}
                      aria-hidden="true"
                      className="-ml-1 opacity-0 transition group-hover:ml-0 group-hover:opacity-100 group-focus-visible:ml-0 group-focus-visible:opacity-100"
                    />
                  </button>
                </Tooltip>
                <div className="flex items-center gap-2.5 font-mono text-xs leading-[1.2] text-muted">
                  <Tooltip content={entry.kind === "qa" ? "Q&A" : "Note"} describe={false}>
                    <span
                      role="img"
                      tabIndex={0}
                      aria-label={entry.kind === "qa" ? "Q&A" : "Note"}
                      className="inline-grid size-6 place-items-center rounded-full border border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {entry.kind === "qa" ? (
                        <CircleHelpIcon size={13} aria-hidden="true" />
                      ) : (
                        <FileTextIcon size={13} aria-hidden="true" />
                      )}
                    </span>
                  </Tooltip>
                  {entry.createdAt && (
                    <time dateTime={entry.createdAt}>{formatTimestamp(entry.createdAt)}</time>
                  )}
                </div>
              </div>
              {entry.kind === "qa" ? (
                <>
                  <h3 className="m-0 mb-1.5 font-serif text-[17px] leading-[1.4] font-semibold text-ink">
                    {entry.prompt}
                  </h3>
                  <p className="m-0 max-w-none font-serif text-[15px] leading-[1.62] text-ink">
                    {entry.answer}
                  </p>
                </>
              ) : (
                <p className="m-0 max-w-none font-serif text-[15px] leading-[1.62] text-ink">
                  {entry.text}
                </p>
              )}
            </motion.div>
            );
          })
        )}
      </AnimatePresence>
    </section>
  );
}
