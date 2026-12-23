import assert from "node:assert/strict";
import test from "node:test";
import { Editor } from "@tiptap/core";
import {
  parseRichMarkdown,
  richMarkdownExtensions,
  serializeRichMarkdown,
} from "../src/lib/richMarkdown.ts";
import { markdownToPlainText, parseMarkdown } from "../src/lib/markdown.ts";

function roundTrip(md: string): string {
  return serializeRichMarkdown(parseRichMarkdown(md));
}

test("empty and whitespace-only strings serialize to empty string", () => {
  assert.equal(roundTrip(""), "");
  assert.equal(roundTrip("   \n\n  "), "");
  assert.equal(serializeRichMarkdown({ type: "doc", content: [{ type: "paragraph" }] }), "");
});

test("round-trips inline formatting (bold, italic, underline, strikethrough, code, links)", () => {
  const md = "Use **bold**, *italic*, <u>underlined</u>, ~~old~~, `inline_code`, and [docs](https://example.com/guide).";
  const out = roundTrip(md);
  assert.equal(out, md);

  // Confirm our renderer parser understands the serialized output identically.
  const blocks = parseMarkdown(out);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0]?.type, "paragraph");
  if (blocks[0]?.type === "paragraph") {
    const types = blocks[0].children.map((n) => n.type);
    assert.ok(types.includes("strong"));
    assert.ok(types.includes("em"));
    assert.ok(types.includes("underline"));
    assert.ok(types.includes("del"));
    assert.ok(types.includes("code"));
    assert.ok(types.includes("link"));
  }
});

test("preserves technical underscores and operators without escaping", () => {
  const md = "Compare `layer_norm` with snake_case_name and 2 * 3 * 4 or a < b.";
  const out = roundTrip(md);
  assert.equal(out, md);
  assert.equal(markdownToPlainText(out), "Compare layer_norm with snake_case_name and 2 * 3 * 4 or a < b.");
});

test("round-trips headings, blockquotes, lists, code blocks, and horizontal rules", () => {
  const md = [
    "## Key idea",
    "",
    "A **concise** summary.",
    "",
    "> Quoted insight",
    "",
    "- First bullet",
    "- Second bullet",
    "",
    "1. Step one",
    "2. Step two",
    "",
    "```ts",
    "const x = 1;",
    "```",
  ].join("\n");

  const out = roundTrip(md);
  const blocks = parseMarkdown(out);
  assert.deepEqual(
    blocks.map((b) => b.type),
    ["heading", "paragraph", "blockquote", "list", "list", "code"],
  );
  if (blocks[0]?.type === "heading") assert.equal(blocks[0].level, 2);
  if (blocks[3]?.type === "list") assert.equal(blocks[3].ordered, false);
  if (blocks[4]?.type === "list") assert.equal(blocks[4].ordered, true);
  if (blocks[5]?.type === "code") {
    assert.equal(blocks[5].language, "ts");
    assert.equal(blocks[5].value, "const x = 1;");
  }
});

test("rejects unsafe link protocols when parsed or toggled via editor commands", () => {
  const editor = new Editor({
    element: null,
    extensions: richMarkdownExtensions,
    content: parseRichMarkdown("Hello world"),
  });
  try {
    editor.commands.selectAll();
    editor.commands.toggleBold();
    assert.equal(serializeRichMarkdown(editor.getJSON()), "**Hello world**");

    editor.commands.toggleItalic();
    assert.equal(serializeRichMarkdown(editor.getJSON()), "***Hello world***");

    // Unsafe javascript: link should not be applied.
    editor.commands.setLink({ href: "javascript:alert(1)" });
    assert.equal(editor.isActive("link"), false);

    // Safe https: link should be applied and serialized cleanly.
    editor.commands.setLink({ href: "https://example.com" });
    assert.equal(editor.isActive("link"), true);
    const md = serializeRichMarkdown(editor.getJSON());
    assert.match(md, /\[.*Hello world.*\]\(https:\/\/example\.com\)/);
  } finally {
    editor.destroy();
  }
});

test("strips unsafe link schemes when parsing raw Markdown", () => {
  const out = roundTrip("See [bad](javascript:alert(1)) and [good](https://example.com).");
  assert.doesNotMatch(out, /javascript:/i);
  assert.match(out, /\[good\]\(https:\/\/example\.com\/?\)/);
});

test("supports hard breaks and paragraph breaks cleanly", () => {
  const md = serializeRichMarkdown({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Line one" },
          { type: "hardBreak" },
          { type: "text", text: "Line two" },
        ],
      },
      {
        type: "paragraph",
        content: [{ type: "text", text: "Second paragraph" }],
      },
    ],
  });

  const blocks = parseMarkdown(md);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0]?.type, "paragraph");
  if (blocks[0]?.type === "paragraph") {
    assert.ok(blocks[0].children.some((n) => n.type === "break"));
  }
  assert.equal(blocks[1]?.type, "paragraph");
});

test("normalizes ProseMirror non-breaking spaces to regular spaces in serialized Markdown", () => {
  const md = serializeRichMarkdown({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Hello", marks: [{ type: "bold" }] },
          { type: "text", text: "\u00a0world" },
        ],
      },
    ],
  });
  assert.equal(md, "**Hello** world");
});

test("toggles block formats (heading, lists, blockquote, code block) and reports active state", () => {
  const editor = new Editor({
    element: null,
    extensions: richMarkdownExtensions,
    content: parseRichMarkdown("Sample text"),
  });
  try {
    editor.commands.selectAll();

    editor.commands.toggleHeading({ level: 2 });
    assert.equal(editor.isActive("heading"), true);
    assert.equal(serializeRichMarkdown(editor.getJSON()), "## Sample text");

    editor.commands.toggleHeading({ level: 2 });
    assert.equal(editor.isActive("heading"), false);
    assert.equal(serializeRichMarkdown(editor.getJSON()), "Sample text");

    editor.commands.toggleBulletList();
    assert.equal(editor.isActive("bulletList"), true);
    assert.match(serializeRichMarkdown(editor.getJSON()), /^[-*] Sample text$/);

    editor.commands.toggleOrderedList();
    assert.equal(editor.isActive("orderedList"), true);
    assert.match(serializeRichMarkdown(editor.getJSON()), /^1\. Sample text$/);

    editor.commands.toggleOrderedList();
    editor.commands.toggleBlockquote();
    assert.equal(editor.isActive("blockquote"), true);
    assert.equal(serializeRichMarkdown(editor.getJSON()), "> Sample text");

    editor.commands.toggleBlockquote();
    editor.commands.toggleCodeBlock();
    assert.equal(editor.isActive("codeBlock"), true);
    assert.equal(serializeRichMarkdown(editor.getJSON()), "```\nSample text\n```");
  } finally {
    editor.destroy();
  }
});

test("toggles underline mark, combines with other marks, and ignores attributed <u> tags", () => {
  const editor = new Editor({
    element: null,
    extensions: richMarkdownExtensions,
    content: parseRichMarkdown("Hello world"),
  });
  try {
    editor.commands.selectAll();
    assert.equal(editor.isActive("underline"), false);

    editor.commands.toggleUnderline();
    assert.equal(editor.isActive("underline"), true);
    assert.equal(serializeRichMarkdown(editor.getJSON()), "<u>Hello world</u>");

    editor.commands.toggleBold();
    const combined = serializeRichMarkdown(editor.getJSON());
    assert.ok(
      combined === "**<u>Hello world</u>**" || combined === "<u>**Hello world**</u>",
      `unexpected combined markdown: ${combined}`,
    );
    assert.equal(markdownToPlainText(combined), "Hello world");

    editor.commands.toggleBold();
    editor.commands.toggleUnderline();
    assert.equal(editor.isActive("underline"), false);
    assert.equal(serializeRichMarkdown(editor.getJSON()), "Hello world");
  } finally {
    editor.destroy();
  }

  // Attributed <u> HTML must not produce an underline mark
  const parsed = parseRichMarkdown('<u onclick="alert(1)">nope</u>');
  const paragraph = parsed.content?.[0];
  const hasUnderlineMark = (paragraph?.content ?? []).some((n) =>
    n.marks?.some((m) => m.type === "underline"),
  );
  assert.equal(hasUnderlineMark, false);
});

test("the reading view keeps the same empty lines as the editor", () => {
  const isEmpty = (block: { type: string; children?: unknown[]; content?: unknown[] }) =>
    block.type === "paragraph" && !(block.children ?? block.content)?.length;
  for (const md of ["a\n\nb", "a\n\n\nb", "a\n\n\n\nb", "a\n\n\n\n\n\nb", "1. x\n2. y\n\n\n\nb", "a\n\n\n\n- x"]) {
    const edited = parseRichMarkdown(md).content ?? [];
    assert.deepEqual(parseMarkdown(md).map(isEmpty), edited.map(isEmpty), JSON.stringify(md));
  }
  assert.equal(markdownToPlainText("a\n\n\n\nb"), markdownToPlainText("a\n\nb"));
});
