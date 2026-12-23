export type MarkdownInline =
  | { type: "text"; value: string }
  | { type: "break" }
  | { type: "code"; value: string }
  | { type: "strong"; children: MarkdownInline[] }
  | { type: "em"; children: MarkdownInline[] }
  | { type: "underline"; children: MarkdownInline[] }
  | { type: "del"; children: MarkdownInline[] }
  | { type: "link"; href: string; title?: string; children: MarkdownInline[] };

export type MarkdownBlock =
  /** No children means an empty line the writer added on purpose. */
  | { type: "paragraph"; children: MarkdownInline[] }
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; children: MarkdownInline[] }
  | { type: "code"; language?: string; value: string }
  | { type: "blockquote"; blocks: MarkdownBlock[] }
  | { type: "list"; ordered: boolean; start: number; items: MarkdownBlock[][] }
  | { type: "hr" };

const SAFE_URL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
const ESCAPABLE = new Set("\\`*_{}[]()#+-.!~|>\"'");
const MAX_INLINE_DEPTH = 16;

/**
 * Validates a Markdown link destination against an allowlist of safe schemes
 * (`http:`, `https:`, `mailto:`). Returns the normalized href or `null` if unsafe.
 */
export function sanitizeMarkdownUrl(raw: string): string | null {
  // Strip ASCII control characters and surrounding whitespace that could obfuscate a scheme.
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/g, "").trim();
  if (!cleaned) return null;
  if (cleaned.startsWith("//")) return null;
  try {
    const parsed = new URL(cleaned);
    if (!SAFE_URL_PROTOCOLS.has(parsed.protocol)) return null;
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.hostname) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9]/.test(ch);
}

function isBlank(line: string): boolean {
  return /^[ \t]*$/.test(line);
}

function isHorizontalRule(line: string): boolean {
  const m = line.match(/^[ ]{0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/);
  return m !== null;
}

function matchFenceOpen(line: string): { char: "`" | "~"; length: number; language?: string } | null {
  const m = line.match(/^[ ]{0,3}(`{3,}|~{3,})[ \t]*([^\s`]*).*$/);
  if (!m) return null;
  const fence = m[1]!;
  const char = fence[0] as "`" | "~";
  // Backtick info strings cannot contain backticks per CommonMark.
  if (char === "`" && line.slice(line.indexOf(fence) + fence.length).includes("`")) {
    return null;
  }
  const language = m[2]?.trim() || undefined;
  return { char, length: fence.length, language };
}

function isFenceClose(line: string, char: "`" | "~", minLength: number): boolean {
  const trimmed = line.replace(/^[ ]{0,3}/, "");
  let count = 0;
  while (count < trimmed.length && trimmed[count] === char) count++;
  if (count < minLength) return false;
  return /^[ \t]*$/.test(trimmed.slice(count));
}

function matchHeading(line: string): { level: 1 | 2 | 3 | 4 | 5 | 6; text: string } | null {
  const m = line.match(/^[ ]{0,3}(#{1,6})(?:[ \t]+(.*))?$/);
  if (!m) return null;
  const level = m[1]!.length as 1 | 2 | 3 | 4 | 5 | 6;
  const raw = (m[2] ?? "").replace(/[ \t]+#+[ \t]*$/, "").trim();
  return { level, text: raw };
}

function isBlockquoteLine(line: string): boolean {
  return /^[ ]{0,3}>/.test(line);
}

interface ListMarker {
  indent: number;
  ordered: boolean;
  start: number;
  contentIndent: number;
  rest: string;
}

function matchListMarker(line: string): ListMarker | null {
  if (isHorizontalRule(line)) return null;
  const unordered = line.match(/^([ ]{0,3})([-*+])([ \t]+)(.*)$/);
  if (unordered) {
    const indent = unordered[1]!.length;
    const markerLen = unordered[2]!.length + unordered[3]!.length;
    return {
      indent,
      ordered: false,
      start: 1,
      contentIndent: indent + markerLen,
      rest: unordered[4]!,
    };
  }
  const ordered = line.match(/^([ ]{0,3})(\d{1,9})([.)])([ \t]+)(.*)$/);
  if (ordered) {
    const indent = ordered[1]!.length;
    const markerLen = ordered[2]!.length + ordered[3]!.length + ordered[4]!.length;
    return {
      indent,
      ordered: true,
      start: Number.parseInt(ordered[2]!, 10),
      contentIndent: indent + markerLen,
      rest: ordered[5]!,
    };
  }
  return null;
}

function leadingSpaces(line: string): number {
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === " ") n += 1;
    else if (line[i] === "\t") n += 2;
    else break;
  }
  return n;
}

function stripIndent(line: string, count: number): string {
  let removed = 0;
  let idx = 0;
  while (idx < line.length && removed < count) {
    if (line[idx] === " ") {
      removed += 1;
      idx += 1;
    } else if (line[idx] === "\t") {
      removed += 2;
      idx += 1;
    } else {
      break;
    }
  }
  return line.slice(idx);
}

function isBlockStarter(line: string): boolean {
  return (
    matchFenceOpen(line) !== null ||
    matchHeading(line) !== null ||
    isHorizontalRule(line) ||
    isBlockquoteLine(line) ||
    matchListMarker(line) !== null
  );
}

/** Parses Markdown text into a typed block/inline AST. */
export function parseMarkdown(source: string): MarkdownBlock[] {
  const normalized = source.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  return parseBlocks(lines);
}

/**
 * How many empty paragraphs the blank lines just before `index` stand for. One or two blank
 * lines only separate blocks; the rich-text editor saves each empty line as two more.
 */
function emptyParagraphsBefore(lines: string[], index: number): number {
  let blank = 0;
  while (blank < index && isBlank(lines[index - blank - 1]!)) blank++;
  return Math.max(0, Math.floor((blank - 1) / 2));
}

function parseBlocks(lines: string[]): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;

    if (isBlank(line)) {
      i++;
      continue;
    }

    if (blocks.length) {
      for (let n = emptyParagraphsBefore(lines, i); n > 0; n--) blocks.push({ type: "paragraph", children: [] });
    }

    // Fenced code block
    const fence = matchFenceOpen(line);
    if (fence) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !isFenceClose(lines[i]!, fence.char, fence.length)) {
        codeLines.push(lines[i]!);
        i++;
      }
      if (i < lines.length) i++; // consume closing fence
      blocks.push({
        type: "code",
        language: fence.language,
        value: codeLines.join("\n"),
      });
      continue;
    }

    // Heading
    const heading = matchHeading(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading.level,
        children: parseInline(heading.text, 0),
      });
      i++;
      continue;
    }

    // Horizontal rule
    if (isHorizontalRule(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    // Blockquote
    if (isBlockquoteLine(line)) {
      const innerLines: string[] = [];
      while (i < lines.length && isBlockquoteLine(lines[i]!)) {
        innerLines.push(lines[i]!.replace(/^[ ]{0,3}>[ ]?/, ""));
        i++;
      }
      blocks.push({
        type: "blockquote",
        blocks: parseBlocks(innerLines),
      });
      continue;
    }

    // List (unordered or ordered)
    const firstMarker = matchListMarker(line);
    if (firstMarker) {
      const ordered = firstMarker.ordered;
      const start = firstMarker.start;
      const items: MarkdownBlock[][] = [];

      while (i < lines.length) {
        const marker = matchListMarker(lines[i]!);
        if (!marker || marker.ordered !== ordered) break;

        const itemLines: string[] = [marker.rest];
        const minIndent = Math.max(2, marker.contentIndent);
        i++;

        while (i < lines.length) {
          const next = lines[i]!;
          if (isBlank(next)) {
            // Look ahead to see if the list item continues with indented lines.
            let look = i + 1;
            while (look < lines.length && isBlank(lines[look]!)) look++;
            if (look < lines.length && leadingSpaces(lines[look]!) >= minIndent) {
              itemLines.push("");
              i++;
              continue;
            }
            // Otherwise a blank line may separate items of the same list.
            i = look;
            break;
          }
          if (leadingSpaces(next) >= minIndent) {
            itemLines.push(stripIndent(next, minIndent));
            i++;
            continue;
          }
          if (isBlockStarter(next)) {
            break;
          }
          // Lazy continuation line belonging to this list item.
          itemLines.push(next.trimStart());
          i++;
        }

        items.push(parseBlocks(itemLines));
      }

      blocks.push({ type: "list", ordered, start, items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (i < lines.length && !isBlank(lines[i]!) && (paraLines.length === 0 || !isBlockStarter(lines[i]!))) {
      paraLines.push(lines[i]!);
      i++;
    }
    blocks.push({
      type: "paragraph",
      children: parseParagraphLines(paraLines),
    });
  }

  return blocks;
}

function parseParagraphLines(lines: string[]): MarkdownInline[] {
  const nodes: MarkdownInline[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const isLast = i === lines.length - 1;
    // Strip optional trailing two spaces or trailing backslash used for hard breaks.
    const cleaned = isLast
      ? raw.trimEnd()
      : raw.replace(/(?:[ ]{2,}|\\)$/, "");
    const parsed = parseInline(cleaned, 0);
    nodes.push(...parsed);
    if (!isLast) {
      nodes.push({ type: "break" });
    }
  }
  return mergeAdjacentText(nodes);
}

function mergeAdjacentText(nodes: MarkdownInline[]): MarkdownInline[] {
  const out: MarkdownInline[] = [];
  for (const node of nodes) {
    const prev = out[out.length - 1];
    if (node.type === "text" && prev?.type === "text") {
      prev.value += node.value;
    } else {
      out.push(node);
    }
  }
  return out;
}

function parseInline(input: string, depth: number): MarkdownInline[] {
  if (!input) return [];
  if (depth >= MAX_INLINE_DEPTH) return [{ type: "text", value: input }];

  const nodes: MarkdownInline[] = [];
  let i = 0;

  const pushText = (value: string) => {
    if (!value) return;
    const prev = nodes[nodes.length - 1];
    if (prev?.type === "text") prev.value += value;
    else nodes.push({ type: "text", value });
  };

  while (i < input.length) {
    const ch = input[i]!;

    // 1. Backslash escape
    if (ch === "\\" && i + 1 < input.length && ESCAPABLE.has(input[i + 1]!)) {
      pushText(input[i + 1]!);
      i += 2;
      continue;
    }

    // 2. Inline code span
    if (ch === "`") {
      let tickCount = 0;
      while (i + tickCount < input.length && input[i + tickCount] === "`") tickCount++;
      const ticks = "`".repeat(tickCount);
      const closeIdx = findClosingTicks(input, i + tickCount, tickCount);
      if (closeIdx !== -1) {
        let code = input.slice(i + tickCount, closeIdx).replace(/\n/g, " ");
        if (code.length >= 2 && code.startsWith(" ") && code.endsWith(" ") && /[^ ]/.test(code)) {
          code = code.slice(1, -1);
        }
        nodes.push({ type: "code", value: code });
        i = closeIdx + tickCount;
        continue;
      }
      pushText(ticks);
      i += tickCount;
      continue;
    }

    // 3. Angle-bracket autolink: <https://...> or <mailto:...>
    if (ch === "<") {
      // 3a. Safe inline underline tag: <u>...</u> (no attributes allowed)
      if (/^<u>/i.test(input.slice(i))) {
        const closeIdx = findClosingUnderlineTag(input, i + 3);
        if (closeIdx !== -1) {
          const inner = input.slice(i + 3, closeIdx);
          if (inner) {
            nodes.push({ type: "underline", children: parseInline(inner, depth + 1) });
            i = closeIdx + 4;
            continue;
          }
        }
      }

      const closeIdx = input.indexOf(">", i + 1);
      if (closeIdx !== -1) {
        const candidate = input.slice(i + 1, closeIdx);
        if (!/\s/.test(candidate) && /^(https?:\/\/|mailto:)/i.test(candidate)) {
          const safe = sanitizeMarkdownUrl(candidate);
          if (safe) {
            const display = candidate.replace(/^mailto:/i, "");
            nodes.push({
              type: "link",
              href: safe,
              children: [{ type: "text", value: display }],
            });
            i = closeIdx + 1;
            continue;
          }
        }
      }
    }

    // 4. Inline link: [label](destination "title")
    if (ch === "[") {
      const linkMatch = matchInlineLink(input, i);
      if (linkMatch) {
        const labelChildren = parseInline(linkMatch.label, depth + 1);
        const safe = sanitizeMarkdownUrl(linkMatch.destination);
        if (safe) {
          nodes.push({
            type: "link",
            href: safe,
            title: linkMatch.title,
            children: labelChildren.length > 0 ? labelChildren : [{ type: "text", value: safe }],
          });
        } else {
          // Unsafe URL: render the label safely without turning it into a link.
          nodes.push(...labelChildren);
        }
        i = linkMatch.end;
        continue;
      }
    }

    // 5. Bare autolink: https://... or http://...
    if (
      (ch === "h" || ch === "H") &&
      !isWordChar(input[i - 1]) &&
      /^https?:\/\/[^\s<>]+/i.test(input.slice(i))
    ) {
      const m = input.slice(i).match(/^https?:\/\/[^\s<>]+/i)!;
      const rawUrl = trimTrailingUrlPunctuation(m[0]!);
      const safe = sanitizeMarkdownUrl(rawUrl);
      if (safe) {
        nodes.push({
          type: "link",
          href: safe,
          children: [{ type: "text", value: rawUrl }],
        });
        i += rawUrl.length;
        continue;
      }
    }

    // 6. Strikethrough: ~~text~~
    if (ch === "~" && input[i + 1] === "~") {
      const closeIdx = findClosingDelimiter(input, i + 2, "~~", false);
      if (closeIdx !== -1) {
        const inner = input.slice(i + 2, closeIdx);
        nodes.push({ type: "del", children: parseInline(inner, depth + 1) });
        i = closeIdx + 2;
        continue;
      }
    }

    // 7. Emphasis & strong: ***, ___, **, __, *, _
    if (ch === "*" || ch === "_") {
      const isUnderscore = ch === "_";
      let run = 0;
      while (i + run < input.length && input[i + run] === ch && run < 3) run++;

      // Try longest valid delimiter first (3 -> 2 -> 1).
      let matched = false;
      for (let len = run; len >= 1; len--) {
        if (isUnderscore && isWordChar(input[i - 1])) break;
        const delim = ch.repeat(len);
        const closeIdx = findClosingDelimiter(input, i + len, delim, isUnderscore);
        if (closeIdx !== -1) {
          const inner = input.slice(i + len, closeIdx);
          const children = parseInline(inner, depth + 1);
          if (len === 3) {
            nodes.push({
              type: "strong",
              children: [{ type: "em", children }],
            });
          } else if (len === 2) {
            nodes.push({ type: "strong", children });
          } else {
            nodes.push({ type: "em", children });
          }
          i = closeIdx + len;
          matched = true;
          break;
        }
      }
      if (matched) continue;
    }

    pushText(ch);
    i++;
  }

  return mergeAdjacentText(nodes);
}

function findClosingTicks(input: string, from: number, count: number): number {
  let i = from;
  while (i < input.length) {
    if (input[i] === "`") {
      let run = 0;
      while (i + run < input.length && input[i + run] === "`") run++;
      if (run === count) return i;
      i += run;
    } else {
      i++;
    }
  }
  return -1;
}

function findClosingUnderlineTag(input: string, from: number): number {
  let i = from;
  let nesting = 1;
  while (i < input.length) {
    const ch = input[i]!;
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "`") {
      let ticks = 0;
      while (i + ticks < input.length && input[i + ticks] === "`") ticks++;
      const close = findClosingTicks(input, i + ticks, ticks);
      if (close !== -1) {
        i = close + ticks;
        continue;
      }
      i += ticks;
      continue;
    }
    if (ch === "<") {
      const slice = input.slice(i);
      if (/^<u>/i.test(slice)) {
        nesting++;
        i += 3;
        continue;
      }
      if (/^<\/u>/i.test(slice)) {
        nesting--;
        if (nesting === 0) return i;
        i += 4;
        continue;
      }
    }
    i++;
  }
  return -1;
}

function findClosingDelimiter(
  input: string,
  from: number,
  delim: string,
  wordBoundary: boolean,
): number {
  // Do not open emphasis right before whitespace.
  if (from >= input.length || /\s/.test(input[from]!)) return -1;

  const len = delim.length;
  let i = from;
  while (i <= input.length - len) {
    const ch = input[i]!;
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "`") {
      let ticks = 0;
      while (i + ticks < input.length && input[i + ticks] === "`") ticks++;
      const close = findClosingTicks(input, i + ticks, ticks);
      if (close !== -1) {
        i = close + ticks;
        continue;
      }
      i += ticks;
      continue;
    }
    if (input.startsWith(delim, i)) {
      // Do not close right after whitespace, and ensure content is non-empty.
      const prev = input[i - 1];
      const next = input[i + len];
      const boundaryOk = !wordBoundary || !isWordChar(next);
      // Avoid splitting a longer run of the same character when closing a single `*` or `_`.
      const exactRunOk = len !== 1 || next !== delim[0];
      if (i > from && prev !== undefined && !/\s/.test(prev) && boundaryOk && exactRunOk) {
        return i;
      }
    }
    i++;
  }
  return -1;
}

function matchInlineLink(
  input: string,
  start: number,
): { label: string; destination: string; title?: string; end: number } | null {
  // Find matching `]` allowing nested brackets and inline code spans.
  let i = start + 1;
  let brackets = 1;
  while (i < input.length && brackets > 0) {
    const ch = input[i]!;
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "`") {
      let ticks = 0;
      while (i + ticks < input.length && input[i + ticks] === "`") ticks++;
      const close = findClosingTicks(input, i + ticks, ticks);
      if (close !== -1) {
        i = close + ticks;
        continue;
      }
      i += ticks;
      continue;
    }
    if (ch === "[") brackets++;
    else if (ch === "]") brackets--;
    i++;
  }
  if (brackets !== 0) return null;

  const label = input.slice(start + 1, i - 1);
  if (input[i] !== "(") return null;

  // Parse destination and optional title inside `(...)`
  let j = i + 1;
  while (j < input.length && /[ \t]/.test(input[j]!)) j++;
  if (j >= input.length) return null;

  let destination = "";
  if (input[j] === "<") {
    const endAngle = input.indexOf(">", j + 1);
    if (endAngle === -1) return null;
    destination = input.slice(j + 1, endAngle);
    j = endAngle + 1;
  } else {
    let parens = 0;
    const destStart = j;
    while (j < input.length) {
      const ch = input[j]!;
      if (ch === "\\" && j + 1 < input.length) {
        j += 2;
        continue;
      }
      if (/\s/.test(ch)) break;
      if (ch === "(") parens++;
      else if (ch === ")") {
        if (parens === 0) break;
        parens--;
      }
      j++;
    }
    destination = input.slice(destStart, j);
  }

  while (j < input.length && /[ \t]/.test(input[j]!)) j++;

  let title: string | undefined;
  if (j < input.length && (input[j] === '"' || input[j] === "'")) {
    const quote = input[j]!;
    const titleStart = j + 1;
    j++;
    while (j < input.length && input[j] !== quote) {
      if (input[j] === "\\" && j + 1 < input.length) j += 2;
      else j++;
    }
    if (j >= input.length) return null;
    title = input.slice(titleStart, j);
    j++;
    while (j < input.length && /[ \t]/.test(input[j]!)) j++;
  }

  if (input[j] !== ")") return null;
  return { label, destination, title, end: j + 1 };
}

function trimTrailingUrlPunctuation(url: string): string {
  let out = url;
  while (out.length > 0) {
    const last = out[out.length - 1]!;
    if (/[.,;:!?]/.test(last)) {
      out = out.slice(0, -1);
      continue;
    }
    if (last === ")") {
      const opens = (out.match(/\(/g) ?? []).length;
      const closes = (out.match(/\)/g) ?? []).length;
      if (closes > opens) {
        out = out.slice(0, -1);
        continue;
      }
    }
    if (last === "]") {
      const opens = (out.match(/\[/g) ?? []).length;
      const closes = (out.match(/\]/g) ?? []).length;
      if (closes > opens) {
        out = out.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return out;
}

/** Converts Markdown source into clean plain text for search indexing and snippets. */
export function markdownToPlainText(source: string): string {
  if (!source.trim()) return "";
  return blocksToPlainText(parseMarkdown(source)).replace(/\s+/g, " ").trim();
}

function blocksToPlainText(blocks: MarkdownBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "paragraph":
        case "heading":
          return inlinesToPlainText(block.children);
        case "code":
          return block.value;
        case "blockquote":
          return blocksToPlainText(block.blocks);
        case "list":
          return block.items.map((item) => blocksToPlainText(item)).join(" ");
        case "hr":
          return "";
      }
    })
    .filter(Boolean)
    .join(" ");
}

function inlinesToPlainText(nodes: MarkdownInline[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text":
        case "code":
          return node.value;
        case "break":
          return " ";
        case "strong":
        case "em":
        case "underline":
        case "del":
        case "link":
          return inlinesToPlainText(node.children);
      }
    })
    .join("");
}
