import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, Connect } from "vite";
import {
  ArrowsFileSchema,
  ConceptsFileSchema,
  LayoutFileSchema,
  LearningPathFileSchema,
  QuestionsFileSchema,
  RelationshipsFileSchema,
  SafeFilenameSchema,
  SubjectSchema,
  TaxonomyFileSchema,
  toSlug,
  validateDataset,
  type Attachment,
  type DatasetBundle,
} from "./src/schema/index.ts";
import { dropBrokenArrows } from "./src/engine/arrows.ts";
import {
  allNodes,
  applySharedNode,
  buildNodeLibrary,
  isSlug,
  keepSharedIds,
  mergeContent,
  sharedContent,
  sharedContents,
  updateSharedNode,
  withoutSharing,
  type NodeRef,
  type SharedContent,
} from "./src/engine/sharedNodes.ts";

export type GraphSummary = {
  slug: string;
  title: string;
  subtitle?: string;
  source: "demo" | "local";
  groupCount: number;
  conceptCount?: number;
};

const SAFE_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
};

const EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
  pdf: "application/pdf",
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function resolveSafeAttachmentPath(
  graphsDir: string,
  slug: string,
  filename: string,
): string | null {
  if (!SAFE_KEY.test(slug)) return null;
  if (!SafeFilenameSchema.safeParse(filename).success) return null;
  const attachmentsDir = path.resolve(graphsDir, slug, "attachments");
  const fullPath = path.resolve(attachmentsDir, filename);
  if (!fullPath.startsWith(attachmentsDir + path.sep)) return null;
  return fullPath;
}

function getDataDir(): string {
  return process.env.KG_DATA_DIR
    ? path.resolve(process.env.KG_DATA_DIR)
    : path.join(os.homedir(), ".knowledge-graph");
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function readJsonFile(p: string): Promise<unknown> {
  const raw = await fs.readFile(p, "utf8");
  return JSON.parse(raw);
}

async function readRequestBuffer(
  req: IncomingMessage,
  maxBytes?: number,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    total += buf.length;
    if (maxBytes !== undefined && total > maxBytes) {
      throw new HttpError(413, `Attachment exceeds maximum size of ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))} MB.`);
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function readRequestBody(req: IncomingMessage): Promise<string> {
  return (await readRequestBuffer(req)).toString("utf8");
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function scanGraphDir(
  baseDir: string,
  source: "demo" | "local",
): Promise<GraphSummary[]> {
  if (!(await exists(baseDir))) return [];
  const entries = await fs.readdir(baseDir, { withFileTypes: true });
  const results: GraphSummary[] = [];

  async function summary(entry: typeof entries[number]): Promise<GraphSummary | undefined> {
    if (!entry.isDirectory() || entry.name.startsWith(".")) return;
    const dir = path.join(baseDir, entry.name);
    const subjectPath = path.join(dir, "subject.json");
    try {
      const subject = SubjectSchema.parse(await readJsonFile(subjectPath));
      let conceptCount: number | undefined;
      const conceptsPath = path.join(dir, "concepts.json");
      if (await exists(conceptsPath)) {
        const c = await readJsonFile(conceptsPath);
        if (c && typeof c === "object" && Array.isArray((c as { concepts?: unknown }).concepts)) {
          conceptCount = (c as { concepts: unknown[] }).concepts.length;
        }
      }
      return {
        slug: subject.slug,
        title: subject.title,
        subtitle: subject.subtitle,
        source,
        groupCount: subject.groups.length,
        conceptCount,
      };
    } catch {
      // Skip malformed directories in listing; CLI validator reports details
    }
  }
  // Bound concurrent reads of potentially large concepts files and retain directory order.
  for (let i = 0; i < entries.length; i += 8) {
    const batch = await Promise.all(entries.slice(i, i + 8).map(summary));
    for (const item of batch) if (item) results.push(item);
  }
  return results.sort((a, b) => a.title.localeCompare(b.title));
}

async function loadBundleFromDir(dir: string): Promise<DatasetBundle> {
  const read = (file: string) => readJsonFile(path.join(dir, file));
  async function optional<T>(file: string, schema: { parse(data: unknown): T }) {
    return await exists(path.join(dir, file)) ? schema.parse(await read(file)) : undefined;
  }
  const [subject, concepts, relationships, taxonomy, learningPath, layout, questions, arrows] = await Promise.all([
    read("subject.json").then(data => SubjectSchema.parse(data)),
    read("concepts.json").then(data => ConceptsFileSchema.parse(data)),
    read("relationships.json").then(data => RelationshipsFileSchema.parse(data)),
    read("taxonomy.json").then(data => TaxonomyFileSchema.parse(data)),
    optional("learning-path.json", LearningPathFileSchema),
    optional("layout.json", LayoutFileSchema),
    optional("questions.json", QuestionsFileSchema),
    optional("arrows.json", ArrowsFileSchema),
  ]);

  return dropBrokenArrows({ subject, concepts, relationships, taxonomy, learningPath, layout, questions, arrows });
}

async function writeBundleToDir(dir: string, bundle: DatasetBundle): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  const writes: Promise<void>[] = [
    fs.writeFile(
      path.join(dir, "subject.json"),
      JSON.stringify(bundle.subject, null, 2) + "\n",
      "utf8",
    ),
    fs.writeFile(
      path.join(dir, "concepts.json"),
      JSON.stringify(bundle.concepts, null, 2) + "\n",
      "utf8",
    ),
    fs.writeFile(
      path.join(dir, "relationships.json"),
      JSON.stringify(bundle.relationships, null, 2) + "\n",
      "utf8",
    ),
    fs.writeFile(
      path.join(dir, "taxonomy.json"),
      JSON.stringify(bundle.taxonomy, null, 2) + "\n",
      "utf8",
    ),
  ];

  const lpPath = path.join(dir, "learning-path.json");
  if (bundle.learningPath) {
    writes.push(
      fs.writeFile(
        lpPath,
        JSON.stringify(bundle.learningPath, null, 2) + "\n",
        "utf8",
      ),
    );
  } else if (await exists(lpPath)) {
    writes.push(fs.unlink(lpPath));
  }

  const layoutPath = path.join(dir, "layout.json");
  if (bundle.layout) {
    writes.push(
      fs.writeFile(
        layoutPath,
        JSON.stringify(bundle.layout, null, 2) + "\n",
        "utf8",
      ),
    );
  } else if (await exists(layoutPath)) {
    writes.push(fs.unlink(layoutPath));
  }

  const questionsPath = path.join(dir, "questions.json");
  if (bundle.questions && bundle.questions.questions.length > 0) {
    writes.push(
      fs.writeFile(
        questionsPath,
        JSON.stringify(bundle.questions, null, 2) + "\n",
        "utf8",
      ),
    );
  } else if (await exists(questionsPath)) {
    writes.push(fs.unlink(questionsPath));
  }

  const arrowsPath = path.join(dir, "arrows.json");
  if (bundle.arrows?.arrows.length) {
    writes.push(fs.writeFile(arrowsPath, JSON.stringify(bundle.arrows, null, 2) + "\n", "utf8"));
  } else if (await exists(arrowsPath)) {
    writes.push(fs.unlink(arrowsPath));
  }

  await Promise.all(writes);
}

// Saving one map can update others, so reads and writes of maps take turns.
let queue: Promise<unknown> = Promise.resolve();
function takeTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = queue.then(work, work);
  queue = turn.catch(() => {});
  return turn;
}

async function localSlugs(graphsDir: string): Promise<string[]> {
  if (!(await exists(graphsDir))) return [];
  const entries = await fs.readdir(graphsDir, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory() && SAFE_KEY.test(entry.name)).map((entry) => entry.name);
}

/** Every readable local map. One damaged map must not block the others. */
async function loadLocalMaps(graphsDir: string, skip = "", mentions: string[] = []): Promise<DatasetBundle[]> {
  const maps: DatasetBundle[] = [];
  for (const slug of await localSlugs(graphsDir)) {
    if (slug === skip) continue;
    const dir = path.join(graphsDir, slug);
    try {
      if (mentions.length) {
        const text = (await Promise.all(["subject.json", "concepts.json"].map((file) => fs.readFile(path.join(dir, file), "utf8")))).join("");
        if (!mentions.some((id) => text.includes(id))) continue;
      }
      const map = await loadBundleFromDir(dir);
      if (map.subject.slug === slug) maps.push(map);
    } catch {
      // The CLI validator reports details.
    }
  }
  return maps;
}

/** Give a node a shared id the first time another map reuses it. */
async function linkNode(graphsDir: string, ref: NodeRef): Promise<{ sharedId: string; content: SharedContent }> {
  const dir = path.join(graphsDir, ref.slug);
  if (!isSlug(ref.slug) || !(await exists(path.join(dir, "subject.json")))) throw new HttpError(404, "That mind map no longer exists.");
  const map = await loadBundleFromDir(dir);
  const node = allNodes(map).find((item) => item.id === ref.id);
  if (!node) throw new HttpError(404, "That node no longer exists.");
  if (!node.sharedId) {
    node.sharedId = `shared-${crypto.randomUUID()}`;
    await writeBundleToDir(dir, map);
  }
  return { sharedId: node.sharedId, content: sharedContent(node) };
}

/** Attachments are stored per map, so give every map that shares a node its own file. */
async function copySharedAttachments(graphsDir: string, maps: DatasetBundle[]) {
  const wanted = new Map<string, string[]>();
  for (const map of maps) {
    for (const node of allNodes(map)) {
      if (!node.sharedId) continue;
      for (const { filename } of node.attachments ?? [])
        wanted.set(filename, [...(wanted.get(filename) ?? []), map.subject.slug]);
    }
  }
  for (const [filename, slugs] of wanted) {
    const files = slugs.map((slug) => resolveSafeAttachmentPath(graphsDir, slug, filename)).filter((file) => file !== null);
    const present = await Promise.all(files.map(exists));
    const source = files[present.indexOf(true)];
    if (!source) continue;
    for (const [i, file] of files.entries()) {
      if (present[i]) continue;
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.copyFile(source, file);
    }
  }
}

/** Save a map and copy edits to its shared nodes to every other map that uses them. */
async function saveWithSharing(
  graphsDir: string,
  slug: string,
  incoming: DatasetBundle,
  opened: Record<string, SharedContent> = {},
): Promise<{ errors: string[]; warnings: string[] }> {
  const dir = path.join(graphsDir, slug);
  const saved = await exists(path.join(dir, "subject.json"))
    ? await loadBundleFromDir(dir).catch(() => undefined)
    : undefined;
  let bundle = saved ? keepSharedIds(incoming, saved) : incoming;
  const onDisk = saved ? sharedContents(saved) : {};
  const nodes = sharedContents(bundle);
  const ids = Object.keys(nodes);
  const others = ids.length ? await loadLocalMaps(graphsDir, slug, ids) : [];
  const updated = [...others];
  for (const id of ids) {
    const before = opened[id] ?? onDisk[id];
    bundle = updateSharedNode(bundle, id, mergeContent(nodes[id], before, onDisk[id]));
    updated.forEach((map, i) => {
      updated[i] = updateSharedNode(map, id, mergeContent(nodes[id], before, sharedContents(map)[id]));
    });
  }

  const validation = validateDataset(bundle, { expectedSlug: slug });
  if (!validation.ok) return { errors: validation.errors.map((e) => `${e.file}: ${e.message}`), warnings: [] };
  const errors: string[] = [];
  for (const [i, map] of updated.entries()) {
    if (map === others[i]) continue;
    // Problems the other map already had should not stop this save.
    const before = new Set(validateDataset(others[i]).errors.map((e) => e.message));
    for (const error of validateDataset(map).errors) {
      if (before.has(error.message)) continue;
      errors.push(error.code === "DUPLICATE_CONCEPT_NAME"
        ? `This node is also on "${map.subject.title}", which already has another node with that name. Choose a different name.`
        : `This node is also on "${map.subject.title}", where the change does not fit: ${error.message}`);
    }
  }
  if (errors.length) return { errors, warnings: [] };

  if (ids.length) await copySharedAttachments(graphsDir, [{ ...bundle, subject: { ...bundle.subject, slug } }, ...updated]);
  for (const [i, map] of updated.entries())
    if (map !== others[i]) await writeBundleToDir(path.join(graphsDir, map.subject.slug), map);
  await writeBundleToDir(dir, bundle);
  return { errors: [], warnings: validation.warnings.map((w) => w.message) };
}

function parseBundlePayload(raw: unknown): {
  bundle?: DatasetBundle;
  errors: string[];
} {
  if (!raw || typeof raw !== "object") {
    return { errors: ["Request body must be a JSON object."] };
  }
  const obj = raw as Record<string, unknown>;
  const errors: string[] = [];

  const subject = SubjectSchema.safeParse(obj.subject);
  if (!subject.success) {
    errors.push(
      ...subject.error.issues.map(
        (i) => `subject.${i.path.join(".")}: ${i.message}`,
      ),
    );
  }
  const concepts = ConceptsFileSchema.safeParse(obj.concepts);
  if (!concepts.success) {
    errors.push(
      ...concepts.error.issues.map(
        (i) => `concepts.${i.path.join(".")}: ${i.message}`,
      ),
    );
  }
  const relationships = RelationshipsFileSchema.safeParse(obj.relationships);
  if (!relationships.success) {
    errors.push(
      ...relationships.error.issues.map(
        (i) => `relationships.${i.path.join(".")}: ${i.message}`,
      ),
    );
  }
  const taxonomy = TaxonomyFileSchema.safeParse(obj.taxonomy);
  if (!taxonomy.success) {
    errors.push(
      ...taxonomy.error.issues.map(
        (i) => `taxonomy.${i.path.join(".")}: ${i.message}`,
      ),
    );
  }

  const learningPath =
    obj.learningPath !== undefined
      ? LearningPathFileSchema.safeParse(obj.learningPath)
      : undefined;
  if (learningPath && !learningPath.success) {
    errors.push(
      ...learningPath.error.issues.map(
        (i) => `learningPath.${i.path.join(".")}: ${i.message}`,
      ),
    );
  }

  const layout =
    obj.layout !== undefined ? LayoutFileSchema.safeParse(obj.layout) : undefined;
  if (layout && !layout.success) {
    errors.push(
      ...layout.error.issues.map(
        (i) => `layout.${i.path.join(".")}: ${i.message}`,
      ),
    );
  }

  const questions =
    obj.questions !== undefined
      ? QuestionsFileSchema.safeParse(obj.questions)
      : undefined;
  if (questions && !questions.success) {
    errors.push(
      ...questions.error.issues.map(
        (i) => `questions.${i.path.join(".")}: ${i.message}`,
      ),
    );
  }

  const arrows = obj.arrows !== undefined ? ArrowsFileSchema.safeParse(obj.arrows) : undefined;
  if (arrows && !arrows.success) {
    errors.push(...arrows.error.issues.map((i) => `arrows.${i.path.join(".")}: ${i.message}`));
  }

  if (
    errors.length > 0 ||
    !subject.success ||
    !concepts.success ||
    !relationships.success ||
    !taxonomy.success
  ) {
    return { errors };
  }

  return {
    bundle: dropBrokenArrows({
      subject: subject.data,
      concepts: concepts.data,
      relationships: relationships.data,
      taxonomy: taxonomy.data,
      learningPath: learningPath?.success ? learningPath.data : undefined,
      layout: layout?.success ? layout.data : undefined,
      questions: questions?.success ? questions.data : undefined,
      arrows: arrows?.success ? arrows.data : undefined,
    }),
    errors: [],
  };
}

export function createStorageMiddleware(repoRoot: string): Connect.NextHandleFunction {
  const demoDir = path.join(repoRoot, "demo");

  return async (req, res, next) => {
    const rawUrl = req.url ?? "";
    if (!rawUrl.startsWith("/api/")) {
      next();
      return;
    }

    const url = new URL(rawUrl, "http://localhost");
    const pathname = url.pathname;
    const dataDir = getDataDir();
    const localGraphsDir = path.join(dataDir, "graphs");
    const stateDir = path.join(dataDir, "state");

    try {
      // GET / POST /api/graphs
      if (pathname === "/api/graphs") {
        if (req.method === "GET") {
          const [localGraphs, demoGraphs] = await Promise.all([
            scanGraphDir(localGraphsDir, "local"),
            scanGraphDir(demoDir, "demo"),
          ]);
          const seen = new Set(localGraphs.map((g) => g.slug));
          const combined = [
            ...localGraphs,
            ...demoGraphs.filter((g) => !seen.has(g.slug)),
          ];
          sendJson(res, 200, {
            storageMode: "disk",
            dataDir,
            graphs: combined,
          });
          return;
        }

        if (req.method === "POST") {
          const bodyText = await readRequestBody(req);
          const body = JSON.parse(bodyText) as {
            title?: string;
            slug?: string;
            subtitle?: string;
            scope?: string;
            firstGroupMeaning?: "concept" | "thing";
            firstConceptMeaning?: "concept" | "thing";
            firstGroupName?: string;
            firstConceptName?: string;
            firstConceptDefinition?: string;
            firstGroupRef?: NodeRef;
            firstConceptRef?: NodeRef;
          };

          const title = body.title?.trim() ?? "";
          if (!title) {
            sendJson(res, 400, { error: "Mind map title is required." });
            return;
          }

          const baseSlug = toSlug(body.slug?.trim() || title);
          if (!baseSlug || !SAFE_KEY.test(baseSlug)) {
            sendJson(res, 400, {
              error: "Slug must be lowercase kebab-case (a-z, 0-9, hyphens).",
            });
            return;
          }

          let slug = baseSlug;
          let suffix = 2;
          while (
            (await exists(path.join(localGraphsDir, slug, "subject.json"))) ||
            (await exists(path.join(demoDir, slug, "subject.json")))
          ) {
            slug = `${baseSlug}-${suffix++}`;
          }

          const firstGroupName = body.firstGroupName?.trim() || "Core concepts";
          const rawGroupId = toSlug(firstGroupName) || "core-concepts";
          const firstConceptName = body.firstConceptName?.trim() || title;
          const firstConceptId = toSlug(firstConceptName) || "overview";
          const firstGroupId =
            rawGroupId === firstConceptId ? `${rawGroupId}-group` : rawGroupId;
          const firstConceptDefinition =
            body.firstConceptDefinition?.trim() &&
            body.firstConceptDefinition.trim().length >= 20
              ? body.firstConceptDefinition.trim()
              : `Foundational entry point for ${title}. Edit this definition to explain the core idea from first principles.`;

          const rootTag =
            firstGroupId === firstConceptId
              ? `${firstGroupId}-topics`
              : firstGroupId;

          let bundle: DatasetBundle = {
            subject: {
              schemaVersion: 1,
              slug,
              title,
              ...(body.subtitle?.trim() ? { subtitle: body.subtitle.trim() } : {}),
              scope:
                body.scope?.trim() ||
                `Interactive mind map exploring ${title} from first principles.`,
              omissions: [],
              learningGoals: [
                `Understand the foundational concepts of ${title} and how they connect.`,
              ],
              defaultConceptId: firstConceptId,
              groups: [
                {
                  id: firstGroupId,
                  meaning: body.firstGroupMeaning ?? "concept",
                  name: firstGroupName,
                  color: "#54c8ed",
                },
              ],
            },
            concepts: {
              concepts: [
                {
                  id: firstConceptId,
                  meaning: body.firstConceptMeaning ?? "concept",
                  name: firstConceptName,
                  aliases: [],
                  groupId: firstGroupId,
                  definition: firstConceptDefinition,
                  qa: [],
                  notes: [],
                  sources: [],
                  attachments: [],
                  parentTags: [rootTag],
                },
              ],
            },
            relationships: { relationships: [] },
            taxonomy: {
              categories: [{ id: rootTag, parents: [] }],
            },
          };

          const errors = await takeTurn(async () => {
            for (const [id, ref] of [[firstGroupId, body.firstGroupRef], [firstConceptId, body.firstConceptRef]] as const) {
              if (!ref) continue;
              const { sharedId, content } = await linkNode(localGraphsDir, ref);
              bundle = applySharedNode(bundle, id, sharedId, content);
            }
            return (await saveWithSharing(localGraphsDir, slug, bundle)).errors;
          });
          if (errors.length) {
            sendJson(res, 400, { error: "Could not initialize mind map", issues: errors });
            return;
          }
          sendJson(res, 200, { ok: true, slug, title });
          return;
        }
      }

      // GET /api/nodes — every node on every local map, to suggest while naming a new one
      if (pathname === "/api/nodes" && req.method === "GET") {
        sendJson(res, 200, { nodes: buildNodeLibrary(await takeTurn(() => loadLocalMaps(localGraphsDir))) });
        return;
      }

      // POST /api/nodes/link — reuse a node from another map
      if (pathname === "/api/nodes/link" && req.method === "POST") {
        const ref = JSON.parse(await readRequestBody(req)) as NodeRef;
        sendJson(res, 200, await takeTurn(() => linkNode(localGraphsDir, ref)));
        return;
      }

      // POST /api/graphs/:slug/clone — clone a demo or local mind map into ~/.knowledge-graph/graphs/
      const cloneMatch = pathname.match(/^\/api\/graphs\/([^/]+)\/clone$/);
      if (req.method === "POST" && cloneMatch) {
        const sourceSlug = decodeURIComponent(cloneMatch[1]);
        if (!SAFE_KEY.test(sourceSlug)) {
          sendJson(res, 400, { error: "Invalid source slug" });
          return;
        }
        const sourceDir = (await exists(path.join(localGraphsDir, sourceSlug, "subject.json")))
          ? path.join(localGraphsDir, sourceSlug)
          : (await exists(path.join(demoDir, sourceSlug, "subject.json")))
            ? path.join(demoDir, sourceSlug)
            : null;
        if (!sourceDir) {
          sendJson(res, 404, { error: `Mind map "${sourceSlug}" not found` });
          return;
        }

        const bodyText = await readRequestBody(req);
        const body = bodyText ? (JSON.parse(bodyText) as { targetSlug?: string; targetTitle?: string }) : {};

        let targetSlug = body.targetSlug?.trim() || `${sourceSlug}-local`;
        if (!SAFE_KEY.test(targetSlug)) {
          sendJson(res, 400, { error: "Target slug must be lowercase kebab-case." });
          return;
        }
        let suffix = 2;
        while (await exists(path.join(localGraphsDir, targetSlug, "subject.json"))) {
          targetSlug = `${body.targetSlug?.trim() || `${sourceSlug}-local`}-${suffix++}`;
        }

        // A clone is an independent copy, so its nodes stop following the original's.
        const sourceBundle = withoutSharing(await takeTurn(() => loadBundleFromDir(sourceDir)));
        const clonedBundle: DatasetBundle = {
          ...sourceBundle,
          subject: {
            ...sourceBundle.subject,
            slug: targetSlug,
            title: body.targetTitle?.trim() || `${sourceBundle.subject.title} (Local)`,
          },
        };

        const targetDir = path.join(localGraphsDir, targetSlug);
        await writeBundleToDir(targetDir, clonedBundle);
        const sourceAttachments = path.join(sourceDir, "attachments");
        if (await exists(sourceAttachments)) {
          await fs.cp(sourceAttachments, path.join(targetDir, "attachments"), {
            recursive: true,
          });
        }
        sendJson(res, 200, {
          ok: true,
          slug: targetSlug,
          title: clonedBundle.subject.title,
        });
        return;
      }

      // POST /api/graphs/:slug/attachments — upload an attachment file to disk
      const attachUploadMatch = pathname.match(/^\/api\/graphs\/([^/]+)\/attachments$/);
      if (req.method === "POST" && attachUploadMatch) {
        const slug = decodeURIComponent(attachUploadMatch[1]);
        if (!SAFE_KEY.test(slug)) {
          sendJson(res, 400, { error: "Invalid mind map slug" });
          return;
        }

        const rawContentType = (req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
        let buffer: Buffer;
        let mimeType: string;
        let originalName: string | undefined;

        if (rawContentType === "application/json") {
          const maxJsonBytes = Math.ceil(MAX_ATTACHMENT_BYTES * 1.4) + 65536;
          const bodyText = (await readRequestBuffer(req, maxJsonBytes)).toString("utf8");
          const body = JSON.parse(bodyText) as {
            data?: string;
            mimeType?: string;
            name?: string;
          };
          if (typeof body.data !== "string" || !body.data.trim()) {
            sendJson(res, 400, { error: "Missing attachment data." });
            return;
          }
          const dataUrlMatch = body.data.match(/^data:([^;]+);base64,(.+)$/s);
          const base64 = dataUrlMatch ? dataUrlMatch[2] : body.data;
          mimeType = (body.mimeType ?? dataUrlMatch?.[1] ?? "").trim().toLowerCase();
          buffer = Buffer.from(base64, "base64");
          if (buffer.length > MAX_ATTACHMENT_BYTES) {
            throw new HttpError(
              413,
              `Attachment exceeds maximum size of ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))} MB.`,
            );
          }
          originalName = typeof body.name === "string" ? body.name.trim() || undefined : undefined;
        } else {
          mimeType = rawContentType;
          buffer = await readRequestBuffer(req, MAX_ATTACHMENT_BYTES);
          const headerName = req.headers["x-attachment-name"];
          if (typeof headerName === "string" && headerName.trim()) {
            try {
              originalName = decodeURIComponent(headerName).trim() || undefined;
            } catch {
              originalName = headerName.trim() || undefined;
            }
          }
        }

        const ext = MIME_TO_EXT[mimeType];
        if (!ext) {
          sendJson(res, 415, {
            error: `Unsupported attachment type "${mimeType || "unknown"}".`,
          });
          return;
        }
        if (buffer.length === 0) {
          sendJson(res, 400, { error: "Attachment file is empty." });
          return;
        }

        const id = `att-${Date.now().toString(36)}-${crypto.randomBytes(6).toString("hex")}`;
        const filename = `${slug}-${id}.${ext}`;
        const targetPath = resolveSafeAttachmentPath(localGraphsDir, slug, filename);
        if (!targetPath) {
          sendJson(res, 400, { error: "Invalid attachment target path." });
          return;
        }

        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, buffer);

        const attachment: Attachment = {
          id,
          filename,
          mimeType,
          ...(originalName ? { name: originalName.slice(0, 120) } : {}),
          createdAt: new Date().toISOString(),
        };
        sendJson(res, 200, { ok: true, attachment });
        return;
      }

      // GET / DELETE /api/graphs/:slug/attachments/:filename
      const attachFileMatch = pathname.match(/^\/api\/graphs\/([^/]+)\/attachments\/([^/]+)$/);
      if (attachFileMatch) {
        let slug: string;
        let filename: string;
        try {
          slug = decodeURIComponent(attachFileMatch[1]);
          filename = decodeURIComponent(attachFileMatch[2]);
        } catch {
          sendJson(res, 400, { error: "Invalid attachment URL encoding." });
          return;
        }

        const localPath = resolveSafeAttachmentPath(localGraphsDir, slug, filename);
        const demoPath = resolveSafeAttachmentPath(demoDir, slug, filename);
        if (!localPath || !demoPath) {
          sendJson(res, 400, { error: "Invalid attachment slug or filename." });
          return;
        }

        if (req.method === "GET") {
          const filePath = (await exists(localPath))
            ? localPath
            : (await exists(demoPath))
              ? demoPath
              : null;
          if (!filePath) {
            sendJson(res, 404, { error: "Attachment not found." });
            return;
          }
          const ext = path.extname(filename).slice(1).toLowerCase();
          const contentType = EXT_TO_MIME[ext] ?? "application/octet-stream";
          const data = await fs.readFile(filePath);
          res.statusCode = 200;
          res.setHeader("Content-Type", contentType);
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          res.setHeader("X-Content-Type-Options", "nosniff");
          res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
          res.end(data);
          return;
        }

        if (req.method === "DELETE") {
          try {
            await fs.unlink(localPath);
          } catch (err) {
            if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
          }
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // GET / PUT /api/graphs/:slug
      const graphMatch = pathname.match(/^\/api\/graphs\/([^/]+)$/);
      if (graphMatch) {
        const slug = decodeURIComponent(graphMatch[1]);
        if (!SAFE_KEY.test(slug)) {
          sendJson(res, 400, { error: "Invalid mind map slug" });
          return;
        }

        if (req.method === "GET") {
          const localCandidate = path.join(localGraphsDir, slug);
          const demoCandidate = path.join(demoDir, slug);

          if (await exists(path.join(localCandidate, "subject.json"))) {
            const bundle = await takeTurn(() => loadBundleFromDir(localCandidate));
            sendJson(res, 200, { source: "local", bundle });
            return;
          }
          if (await exists(path.join(demoCandidate, "subject.json"))) {
            const bundle = await loadBundleFromDir(demoCandidate);
            sendJson(res, 200, { source: "demo", bundle });
            return;
          }
          sendJson(res, 404, { error: `Mind map "${slug}" not found` });
          return;
        }

        if (req.method === "PUT") {
          const bodyText = await readRequestBody(req);
          const body = JSON.parse(bodyText);
          const { bundle, errors: parseErrors } = parseBundlePayload(body);
          if (!bundle || parseErrors.length > 0) {
            sendJson(res, 400, {
              error: "Schema validation failed",
              issues: parseErrors,
            });
            return;
          }

          const { errors, warnings } = await takeTurn(() =>
            saveWithSharing(localGraphsDir, slug, bundle, body.sharedBase),
          );
          if (errors.length) {
            sendJson(res, 400, { error: "Structural validation failed", issues: errors });
            return;
          }
          sendJson(res, 200, { ok: true, warnings });
          return;
        }
      }

      // GET / PUT /api/state/:key
      const stateMatch = pathname.match(/^\/api\/state\/([^/]+)$/);
      if (stateMatch) {
        const key = decodeURIComponent(stateMatch[1]);
        if (!SAFE_KEY.test(key)) {
          sendJson(res, 400, { error: "Invalid state key" });
          return;
        }
        const filePath = path.join(stateDir, `${key}.json`);

        if (req.method === "GET") {
          if (!(await exists(filePath))) {
            sendJson(res, 200, { exists: false, data: null });
            return;
          }
          const data = await readJsonFile(filePath);
          sendJson(res, 200, { exists: true, data });
          return;
        }

        if (req.method === "PUT") {
          const bodyText = await readRequestBody(req);
          const parsed = JSON.parse(bodyText);
          await fs.mkdir(stateDir, { recursive: true });
          await fs.writeFile(filePath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      sendJson(res, 404, { error: "Unknown API endpoint" });
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      sendJson(res, status, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };
}

export function kgStoragePlugin(): Plugin {
  let root = process.cwd();
  return {
    name: "kg-storage",
    configResolved(config) {
      root = config.root;
    },
    configureServer(server) {
      server.middlewares.use(createStorageMiddleware(root));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createStorageMiddleware(root));
    },
  };
}
