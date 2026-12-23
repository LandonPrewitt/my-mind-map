import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  markdownToPlainText,
  parseMarkdown,
  sanitizeMarkdownUrl,
} from "../src/lib/markdown.ts";
import { Markdown } from "../src/components/Markdown.tsx";

test("parses paragraphs and single-newline line breaks", () => {
  const blocks = parseMarkdown("First line\nSecond line\n\nSecond paragraph");
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks[0], {
    type: "paragraph",
    children: [
      { type: "text", value: "First line" },
      { type: "break" },
      { type: "text", value: "Second line" },
    ],
  });
  assert.deepEqual(blocks[1], {
    type: "paragraph",
    children: [{ type: "text", value: "Second paragraph" }],
  });
});

test("parses headings, horizontal rules, blockquotes, and lists", () => {
  const md = [
    "# Overview",
    "## Key ideas ##",
    "",
    "> A **quoted** point",
    "> with a second line",
    "",
    "- First bullet",
    "  - Nested bullet",
    "- Second bullet",
    "",
    "3. Third step",
    "4. Fourth step",
    "",
    "---",
  ].join("\n");

  const blocks = parseMarkdown(md);
  assert.equal(blocks[0]?.type, "heading");
  assert.equal(blocks[0]?.type === "heading" && blocks[0].level, 1);
  assert.equal(blocks[1]?.type, "heading");
  assert.equal(blocks[1]?.type === "heading" && blocks[1].level, 2);
  assert.equal(blocks[2]?.type, "blockquote");
  assert.equal(blocks[3]?.type, "list");
  if (blocks[3]?.type === "list") {
    assert.equal(blocks[3].ordered, false);
    assert.equal(blocks[3].items.length, 2);
    assert.equal(blocks[3].items[0]?.[1]?.type, "list");
  }
  assert.equal(blocks[4]?.type, "list");
  if (blocks[4]?.type === "list") {
    assert.equal(blocks[4].ordered, true);
    assert.equal(blocks[4].start, 3);
    assert.equal(blocks[4].items.length, 2);
  }
  assert.deepEqual(blocks[5], { type: "hr" });
});

test("parses inline formatting and preserves technical underscores and math", () => {
  const blocks = parseMarkdown(
    "**bold** _italic_ ***both*** ~~old~~ `inline_code` snake_case_name 2 * 3 * 4 \\*literal\\*",
  );
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0]?.type, "paragraph");
  if (blocks[0]?.type === "paragraph") {
    const types = blocks[0].children.map((n) => n.type);
    assert.ok(types.includes("strong"));
    assert.ok(types.includes("em"));
    assert.ok(types.includes("del"));
    assert.ok(types.includes("code"));
  }
  const plain = markdownToPlainText("snake_case_name and layer_norm and 2 * 3 * 4");
  assert.equal(plain, "snake_case_name and layer_norm and 2 * 3 * 4");
});

test("parses fenced code blocks verbatim without inline parsing", () => {
  const md = [
    "```ts",
    "const x = **not bold**;",
    "<script>alert(1)</script>",
    "```",
  ].join("\n");

  const blocks = parseMarkdown(md);
  assert.deepEqual(blocks, [
    {
      type: "code",
      language: "ts",
      value: "const x = **not bold**;\n<script>alert(1)</script>",
    },
  ]);
});

test("handles links with balanced parentheses, autolinks, and safe URL validation", () => {
  assert.equal(sanitizeMarkdownUrl("https://example.com/a(b)"), "https://example.com/a(b)");
  assert.equal(sanitizeMarkdownUrl("http://example.com"), "http://example.com/");
  assert.equal(sanitizeMarkdownUrl("mailto:ada@example.com"), "mailto:ada@example.com");

  // Unsafe schemes must be rejected
  assert.equal(sanitizeMarkdownUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeMarkdownUrl("JAVASCRIPT:alert(1)"), null);
  assert.equal(sanitizeMarkdownUrl("java\tscript:alert(1)"), null);
  assert.equal(sanitizeMarkdownUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(sanitizeMarkdownUrl("vbscript:msgbox(1)"), null);
  assert.equal(sanitizeMarkdownUrl("file:///etc/passwd"), null);
  assert.equal(sanitizeMarkdownUrl("//evil.example/path"), null);

  const md =
    "See [Attention](https://en.wikipedia.org/wiki/Attention_(machine_learning)), " +
    "[bad](javascript:alert(1)), <https://arxiv.org/abs/2106.09685>, and https://example.com/docs.";
  const blocks = parseMarkdown(md);
  assert.equal(blocks[0]?.type, "paragraph");
  if (blocks[0]?.type === "paragraph") {
    const links = blocks[0].children.filter((n) => n.type === "link");
    assert.equal(links.length, 3);
    assert.equal(links[0]?.type === "link" && links[0].href, "https://en.wikipedia.org/wiki/Attention_(machine_learning)");
    assert.equal(links[1]?.type === "link" && links[1].href, "https://arxiv.org/abs/2106.09685");
    assert.equal(links[2]?.type === "link" && links[2].href, "https://example.com/docs");
  }
});

test("markdownToPlainText strips Markdown syntax for search", () => {
  const md = [
    "## **Low-Rank** Adaptation",
    "",
    "Adapts [LLMs](https://arxiv.org/abs/2106.09685) with `rank-r` updates.",
    "",
    "- Fast *fine-tuning*",
    "- Lower ~~memory~~ footprint",
  ].join("\n");

  assert.equal(
    markdownToPlainText(md),
    "Low-Rank Adaptation Adapts LLMs with rank-r updates. Fast fine-tuning Lower memory footprint",
  );
});

test("Markdown component renders safe HTML, external links, and conditional drop cap", () => {
  const xss = '<script>alert("xss")</script> [click](javascript:alert(1)) [safe](https://example.com)';
  const html = renderToStaticMarkup(createElement(Markdown, { source: xss, dropCap: true }));

  assert.doesNotMatch(html, /<script>/i);
  assert.match(html, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /javascript:/i);
  assert.match(
    html,
    /<a href="https:\/\/example\.com\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>safe<\/a>/,
  );
  assert.match(html, /first-letter:uppercase/);

  // Leading heading should not receive drop cap
  const headingHtml = renderToStaticMarkup(
    createElement(Markdown, { source: "# Heading\n\nParagraph", dropCap: true }),
  );
  assert.match(headingHtml, /<h3[^>]*>Heading<\/h3>/);
  assert.doesNotMatch(headingHtml, /first-letter:uppercase/);
});

test("parses safe <u> underline tags, nested formatting, and rejects attributes", () => {
  const blocks = parseMarkdown(
    "<u>underlined</u>, <U>upper</U>, <u>**bold** and *italic*</u>, **<u>both</u>**, <u>code `</u>` inside</u>",
  );
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0]?.type, "paragraph");
  if (blocks[0]?.type === "paragraph") {
    const underlines = blocks[0].children.filter((n) => n.type === "underline");
    assert.equal(underlines.length, 4);
    assert.deepEqual(underlines[0], {
      type: "underline",
      children: [{ type: "text", value: "underlined" }],
    });
    assert.deepEqual(underlines[2], {
      type: "underline",
      children: [
        { type: "strong", children: [{ type: "text", value: "bold" }] },
        { type: "text", value: " and " },
        { type: "em", children: [{ type: "text", value: "italic" }] },
      ],
    });
    assert.deepEqual(underlines[3], {
      type: "underline",
      children: [
        { type: "text", value: "code " },
        { type: "code", value: "</u>" },
        { type: "text", value: " inside" },
      ],
    });
    const boldWithUnderline = blocks[0].children.find((n) => n.type === "strong");
    assert.deepEqual(boldWithUnderline, {
      type: "strong",
      children: [{ type: "underline", children: [{ type: "text", value: "both" }] }],
    });
  }

  // Plain text stripping removes <u> and </u> cleanly
  assert.equal(
    markdownToPlainText("Key <u>concept</u> with <u>**bold**</u> text."),
    "Key concept with bold text.",
  );

  // Safe rendering produces <u>, while attributed tags are escaped as literal text (no XSS)
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      source: '<u>safe</u> <u onclick="alert(1)">unsafe</u> <u></u> <u>unclosed',
    }),
  );
  assert.match(html, /<u class="[^"]*underline[^"]*">safe<\/u>/);
  assert.doesNotMatch(html, /<u[^>]*onclick/i);
  assert.match(html, /&lt;u onclick=&quot;alert\(1\)&quot;&gt;unsafe&lt;\/u&gt;/);
  assert.match(html, /&lt;u&gt;&lt;\/u&gt;/);
  assert.match(html, /&lt;u&gt;unclosed/);
});
