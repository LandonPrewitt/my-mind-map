import type { Extensions, JSONContent } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { sanitizeMarkdownUrl } from "./markdown";

/**
 * Shared TipTap extensions for the live Markdown editor.
 * Supports all Markdown constructs rendered by `src/components/Markdown.tsx`:
 * headings, paragraphs, hard breaks, bold, italic, strikethrough, inline code,
 * fenced code blocks, blockquotes, bullet/ordered lists, horizontal rules, and links.
 */
export const richMarkdownExtensions: Extensions = [
  StarterKit.configure({
    underline: false,
    heading: { levels: [1, 2, 3, 4, 5, 6] },
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: "https",
      HTMLAttributes: {
        rel: "noopener noreferrer",
        target: "_blank",
      },
      isAllowedUri: (url) => sanitizeMarkdownUrl(url) !== null,
      validate: (url) => sanitizeMarkdownUrl(url) !== null,
    },
  }),
];

/**
 * Preserve plain text characters (such as `snake_case_name`, `2 * 3 * 4`, and
 * `a < b`) without unnecessary backslash escapes or HTML entities when
 * serializing Markdown.
 */
const markdownManager = new MarkdownManager({
  extensions: richMarkdownExtensions,
});
Object.defineProperty(markdownManager, "encodeTextForMarkdown", {
  value: (text: string) => text.replace(/\u00a0/g, " "),
});

function sanitizeDocLinks(node: JSONContent): JSONContent {
  const marks = node.marks
    ? node.marks.flatMap((mark) => {
        if (mark.type !== "link") return [mark];
        const href = typeof mark.attrs?.href === "string" ? sanitizeMarkdownUrl(mark.attrs.href) : null;
        if (!href) return [];
        return [{ ...mark, attrs: { ...mark.attrs, href } }];
      })
    : undefined;

  const content = node.content ? node.content.map(sanitizeDocLinks) : undefined;
  return {
    ...node,
    ...(marks ? (marks.length > 0 ? { marks } : { marks: undefined }) : {}),
    ...(content ? { content } : {}),
  };
}

/** Parses Markdown text into a TipTap/ProseMirror JSON document. */
export function parseRichMarkdown(source: string): JSONContent {
  const normalized = source.replace(/\r\n?/g, "\n");
  if (!normalized.trim()) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }
  const parsed = markdownManager.parse(normalized);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.content) || parsed.content.length === 0) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }
  return sanitizeDocLinks(parsed);
}

/** Serializes a TipTap/ProseMirror JSON document back into clean standard Markdown. */
export function serializeRichMarkdown(doc: JSONContent): string {
  const raw = markdownManager.serialize(doc);
  // Normalize empty-only documents to "" so optional definitions stay cleanly empty.
  if (!raw.replace(/\u00a0/g, " ").trim()) return "";
  return raw.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
}
