import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { parseMarkdown, type MarkdownBlock, type MarkdownInline } from "../lib/markdown";
import { cn } from "../lib/cn";
import { CheckIcon } from "./icons/check";
import { CopyIcon } from "./icons/copy";
import type { AnimatedIconHandle } from "./icons/types";
import { Tooltip } from "./ui/Tooltip";

export const DEFINITION_DROP_CAP_CLASS =
  "first-letter:float-left first-letter:pt-[0.08em] first-letter:pr-[0.14em] first-letter:font-serif first-letter:text-[2.6em] first-letter:leading-[0.84] first-letter:text-accent first-letter:uppercase";

function CopyInlineButton({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iconRef = useRef<AnimatedIconHandle>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts; ignore silently.
    }
  }

  const Icon = copied ? CheckIcon : CopyIcon;
  return (
    <Tooltip content={copied ? "Copied" : label} describe={false}>
      <button
        type="button"
        aria-label={label}
        onClick={() => void handleCopy()}
        onPointerEnter={(e) => {
          if (e.pointerType !== "touch") iconRef.current?.startAnimation();
        }}
        onPointerLeave={() => iconRef.current?.stopAnimation()}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) iconRef.current?.startAnimation();
        }}
        onBlur={() => iconRef.current?.stopAnimation()}
        className={cn(
          "inline-flex size-5 cursor-pointer items-center justify-center rounded-sm text-muted/75 transition select-none",
          "hover:bg-accent/12 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          "active:scale-92",
          copied && "text-accent",
          className,
        )}
      >
        <Icon ref={iconRef} size={12} aria-hidden="true" className="pointer-events-none" />
      </button>
    </Tooltip>
  );
}

function renderInlines(nodes: MarkdownInline[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case "text":
        return <Fragment key={key}>{node.value}</Fragment>;
      case "break":
        return <br key={key} />;
      case "code":
        return (
          <code
            key={key}
            className="rounded-sm border border-line/70 bg-canvas px-1 py-0.5 font-mono text-[0.84em] text-accent"
          >
            {node.value}
          </code>
        );
      case "strong":
        return (
          <strong key={key} className="font-semibold text-ink">
            {renderInlines(node.children, key)}
          </strong>
        );
      case "em":
        return (
          <em key={key} className="italic">
            {renderInlines(node.children, key)}
          </em>
        );
      case "underline":
        return (
          <u key={key} className="underline decoration-current/65 underline-offset-2">
            {renderInlines(node.children, key)}
          </u>
        );
      case "del":
        return (
          <del key={key} className="text-muted line-through">
            {renderInlines(node.children, key)}
          </del>
        );
      case "link":
        return (
          <span key={key} className="inline-flex max-w-full items-baseline gap-0.5">
            <a
              href={node.href}
              title={node.title}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline decoration-accent/45 underline-offset-2 transition hover:decoration-accent focus-visible:rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {renderInlines(node.children, key)}
            </a>
            <CopyInlineButton
              value={node.href}
              label="Copy link"
              className="relative top-[2px] shrink-0"
            />
          </span>
        );
    }
  });
}

function renderHeading(level: 1 | 2 | 3 | 4 | 5 | 6, children: ReactNode, key: string): ReactNode {
  switch (level) {
    case 1:
      return (
        <h3 key={key} className="m-0 mt-3 first:mt-0 font-serif text-[1.28em] leading-snug font-semibold text-ink">
          {children}
        </h3>
      );
    case 2:
      return (
        <h4 key={key} className="m-0 mt-2.5 first:mt-0 font-serif text-[1.14em] leading-snug font-semibold text-ink">
          {children}
        </h4>
      );
    case 3:
      return (
        <h5 key={key} className="m-0 mt-2 first:mt-0 font-sans text-[1em] leading-snug font-semibold text-accent">
          {children}
        </h5>
      );
    default:
      return (
        <h6
          key={key}
          className="m-0 mt-2 first:mt-0 font-sans text-[0.86em] leading-snug font-semibold tracking-[0.04em] text-muted uppercase"
        >
          {children}
        </h6>
      );
  }
}

function renderBlocks(blocks: MarkdownBlock[], keyPrefix: string, dropCap: boolean): ReactNode[] {
  return blocks.map((block, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (block.type) {
      case "paragraph": {
        const useDropCap =
          dropCap && index === 0 && block.children[0]?.type !== "code";
        return (
          <p
            key={key}
            className={cn(
              "m-0 p-0 text-[1em] leading-[1.55]",
              useDropCap && DEFINITION_DROP_CAP_CLASS,
            )}
          >
            {block.children.length ? renderInlines(block.children, key) : <br />}
          </p>
        );
      }
      case "heading":
        return renderHeading(block.level, renderInlines(block.children, key), key);
      case "code":
        return (
          <div
            key={key}
            className="group/code relative overflow-hidden rounded-control border border-line bg-canvas"
          >
            <div className="flex items-center justify-between gap-2 border-b border-line/70 px-2.5 py-1">
              <span className="font-mono text-[10px] tracking-[0.05em] text-muted uppercase">
                {block.language || "code"}
              </span>
              <CopyInlineButton value={block.value} label="Copy code" />
            </div>
            <pre className="m-0 overflow-x-auto px-3 py-2 font-mono text-[0.86em] leading-relaxed text-ink">
              <code>{block.value}</code>
            </pre>
          </div>
        );
      case "blockquote":
        return (
          <blockquote
            key={key}
            className="m-0 space-y-1.5 rounded-r-control border-l-2 border-accent/60 bg-accent/6 py-1.5 pr-2.5 pl-3 text-muted [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
          >
            {renderBlocks(block.blocks, key, false)}
          </blockquote>
        );
      case "list": {
        const ListTag = block.ordered ? "ol" : "ul";
        return (
          <ListTag
            key={key}
            start={block.ordered && block.start !== 1 ? block.start : undefined}
            className={cn(
              "m-0 space-y-1 pl-5",
              block.ordered
                ? "list-decimal marker:font-mono marker:text-[0.86em] marker:text-accent/80"
                : "list-disc marker:text-accent/80",
            )}
          >
            {block.items.map((itemBlocks, itemIndex) => (
              <li
                key={`${key}-li-${itemIndex}`}
                className="leading-[1.55] [&>ol]:mt-1 [&>p]:m-0 [&>ul]:mt-1"
              >
                {renderBlocks(itemBlocks, `${key}-li-${itemIndex}`, false)}
              </li>
            ))}
          </ListTag>
        );
      }
      case "hr":
        return <hr key={key} className="my-2.5 border-0 border-t border-line" />;
    }
  });
}

export function Markdown({
  source,
  dropCap = false,
  className,
}: {
  source: string;
  /** Apply the Folio drop cap when the content starts with a paragraph. */
  dropCap?: boolean;
  className?: string;
}) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  if (blocks.length === 0) return null;
  return (
    <div
      data-markdown-content
      className={cn(
        "space-y-2 [overflow-wrap:anywhere] transition-[font-size] duration-150 ease-fluid motion-reduce:transition-none",
        className,
        "text-[length:var(--definition-font-size,13px)]",
      )}
    >
      {renderBlocks(blocks, "md", dropCap)}
    </div>
  );
}
