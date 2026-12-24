import {
  PreferencesSchema,
  SubjectUserStateSchema,
  type Attachment,
  type DatasetBundle,
  type Preferences,
  type SubjectUserState,
} from "../schema";
import { sharedContents, type LibraryNode, type NodeRef, type SharedContent } from "../engine/sharedNodes";

export type GraphSummary = {
  slug: string;
  title: string;
  subtitle?: string;
  source: "demo" | "local";
  groupCount: number;
  conceptCount?: number;
};

export type StorageMode = "disk" | "browser";

let cachedMode: StorageMode | null = null;

export async function listGraphs(): Promise<{
  graphs: GraphSummary[];
  storageMode: StorageMode;
  dataDir?: string;
}> {
  try {
    const res = await fetch("/api/graphs", { cache: "no-store" });
    if (res.ok && res.headers.get("content-type")?.includes("application/json")) {
      const payload = (await res.json()) as {
        storageMode: StorageMode;
        dataDir?: string;
        graphs: GraphSummary[];
      };
      cachedMode = "disk";
      return payload;
    }
  } catch {
    // Fall back to bundled demos in static builds
  }

  cachedMode = "browser";
  const { demos: bundles } = await import("./bundledDemos");
  const graphs: GraphSummary[] = [...bundles.values()]
    .map((b) => ({
      slug: b.subject.slug,
      title: b.subject.title,
      subtitle: b.subject.subtitle,
      source: "demo" as const,
      groupCount: b.subject.groups.length,
      conceptCount: b.concepts.concepts.length,
    }))
    .sort((a, b) => a.title.localeCompare(b.title));

  return { graphs, storageMode: "browser" };
}

export async function loadGraphBundle(slug: string): Promise<{
  source: "demo" | "local";
  bundle: DatasetBundle;
}> {
  if (cachedMode !== "browser") {
    try {
      const res = await fetch(`/api/graphs/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      if (res.ok && res.headers.get("content-type")?.includes("application/json")) {
        const data = (await res.json()) as {
          source: "demo" | "local";
          bundle: DatasetBundle;
        };
        cachedMode = "disk";
        return data;
      }
    } catch {
      // Fall back to bundled demo
    }
  }

  const { demos: bundles } = await import("./bundledDemos");
  const bundle = bundles.get(slug);
  if (!bundle) {
    throw new Error(`Mind map "${slug}" not found.`);
  }
  return { source: "demo", bundle };
}

const PREFS_LOCAL_KEY = "kg:preferences:v1";
const subjectLocalKey = (slug: string) => `kg:state:${slug}:v1`;

export function defaultPreferences(): Preferences {
  // Only a fresh profile starts with false. Older saved preferences lack this field.
  return PreferencesSchema.parse({ tourSeen: false });
}

export function defaultSubjectState(): SubjectUserState {
  return SubjectUserStateSchema.parse({});
}

export async function loadPreferences(): Promise<Preferences> {
  if (cachedMode !== "browser") {
    try {
      const res = await fetch("/api/state/preferences", { cache: "no-store" });
      if (res.ok && res.headers.get("content-type")?.includes("application/json")) {
        const { exists, data } = (await res.json()) as { exists: boolean; data: unknown };
        if (exists && data) {
          const parsed = PreferencesSchema.safeParse(data);
          if (parsed.success) return parsed.data;
        }
      }
    } catch {
      // Fall back to localStorage
    }
  }

  try {
    const raw = localStorage.getItem(PREFS_LOCAL_KEY);
    if (raw) {
      const parsed = PreferencesSchema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
    }
  } catch {
    // ignore
  }
  return defaultPreferences();
}

export async function savePreferences(prefs: Preferences): Promise<boolean> {
  const valid = PreferencesSchema.parse(prefs);
  try {
    localStorage.setItem(PREFS_LOCAL_KEY, JSON.stringify(valid));
  } catch {
    // ignore
  }

  if (cachedMode === "disk") {
    try {
      const res = await fetch("/api/state/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(valid),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
  return true;
}

export async function loadSubjectState(slug: string): Promise<SubjectUserState> {
  if (cachedMode !== "browser") {
    try {
      const res = await fetch(`/api/state/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      if (res.ok && res.headers.get("content-type")?.includes("application/json")) {
        const { exists, data } = (await res.json()) as { exists: boolean; data: unknown };
        if (exists && data) {
          const parsed = SubjectUserStateSchema.safeParse(data);
          if (parsed.success) return parsed.data;
        }
      }
    } catch {
      // Fall back to localStorage
    }
  }

  try {
    const raw = localStorage.getItem(subjectLocalKey(slug));
    if (raw) {
      const parsed = SubjectUserStateSchema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
    }
  } catch {
    // ignore
  }
  return defaultSubjectState();
}

export async function saveSubjectState(
  slug: string,
  state: SubjectUserState,
): Promise<boolean> {
  const valid = SubjectUserStateSchema.parse(state);
  try {
    localStorage.setItem(subjectLocalKey(slug), JSON.stringify(valid));
  } catch {
    // ignore
  }

  if (cachedMode === "disk") {
    try {
      const res = await fetch(`/api/state/${encodeURIComponent(slug)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(valid),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
  return true;
}

export type SaveGraphResult =
  | { ok: true; warnings: string[] }
  | { ok: false; error: string; issues: string[] };

export async function saveGraphBundle(
  slug: string,
  bundle: DatasetBundle,
  /** The map as it was before this edit, so the server can tell what changed on shared nodes. */
  before: DatasetBundle,
): Promise<SaveGraphResult> {
  if (cachedMode !== "disk") {
    return {
      ok: false,
      error: "Saving mind map edits requires local disk mode (npm run dev).",
      issues: [],
    };
  }
  try {
    const res = await fetch(`/api/graphs/${encodeURIComponent(slug)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...bundle, sharedBase: sharedContents(before) }),
    });
    const payload = (await res.json()) as {
      ok?: boolean;
      warnings?: string[];
      error?: string;
      issues?: string[];
    };
    if (!res.ok) {
      return {
        ok: false,
        error: payload.error ?? `HTTP ${res.status}`,
        issues: payload.issues ?? [],
      };
    }
    return { ok: true, warnings: payload.warnings ?? [] };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      issues: [],
    };
  }
}

/** Every node on every local map. Empty in the browser-only demo, which cannot save. */
export async function listNodes(): Promise<LibraryNode[]> {
  if (cachedMode !== "disk") return [];
  const res = await fetch("/api/nodes", { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()) as { nodes: LibraryNode[] }).nodes;
}

export async function linkNode(ref: NodeRef): Promise<{ sharedId: string; content: SharedContent }> {
  const res = await fetch("/api/nodes/link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug: ref.slug, id: ref.id }),
  });
  const payload = await res.json();
  if (!res.ok) throw new Error(payload.error ?? "Could not reuse that node.");
  return payload;
}

export async function cloneGraphToLocal(
  sourceSlug: string,
  targetSlug?: string,
  targetTitle?: string,
): Promise<{ slug: string; title: string }> {
  const res = await fetch(
    `/api/graphs/${encodeURIComponent(sourceSlug)}/clone`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetSlug, targetTitle }),
    },
  );
  const payload = (await res.json()) as {
    slug?: string;
    title?: string;
    error?: string;
  };
  if (!res.ok || !payload.slug) {
    throw new Error(payload.error ?? "Failed to clone mind map.");
  }
  return { slug: payload.slug, title: payload.title ?? payload.slug };
}

export type CreateGraphInput = {
  title: string;
  slug?: string;
  subtitle?: string;
  scope?: string;
  firstGroupMeaning?: "concept" | "thing";
  firstConceptMeaning?: "concept" | "thing";
  firstGroupName?: string;
  firstConceptName?: string;
  firstConceptDefinition?: string;
  /** Reuse these nodes from other maps instead of making new ones. */
  firstGroupRef?: NodeRef;
  firstConceptRef?: NodeRef;
};

export async function createLocalGraph(
  input: CreateGraphInput,
): Promise<{ slug: string; title: string }> {
  const res = await fetch("/api/graphs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await res.json()) as {
    slug?: string;
    title?: string;
    error?: string;
    issues?: string[];
  };
  if (!res.ok || !payload.slug) {
    const detail = payload.issues?.length ? ` (${payload.issues.join("; ")})` : "";
    throw new Error((payload.error ?? "Failed to create mind map.") + detail);
  }
  return { slug: payload.slug, title: payload.title ?? input.title };
}

export function attachmentUrl(slug: string, filename: string): string {
  return `/api/graphs/${encodeURIComponent(slug)}/attachments/${encodeURIComponent(filename)}`;
}

export async function uploadAttachment(
  slug: string,
  file: Blob,
  name?: string,
): Promise<Attachment> {
  if (cachedMode !== "disk") {
    throw new Error("Uploading attachments requires local disk mode (npm run dev).");
  }
  const fileName = name ?? (file instanceof File ? file.name : undefined);
  const headers: Record<string, string> = {
    "Content-Type": file.type || "image/png",
  };
  if (fileName) {
    headers["X-Attachment-Name"] = encodeURIComponent(fileName);
  }
  const res = await fetch(`/api/graphs/${encodeURIComponent(slug)}/attachments`, {
    method: "POST",
    headers,
    body: file,
  });
  const payload = (await res.json()) as {
    ok?: boolean;
    attachment?: Attachment;
    error?: string;
  };
  if (!res.ok || !payload.attachment) {
    throw new Error(payload.error ?? `Failed to upload attachment (HTTP ${res.status}).`);
  }
  return payload.attachment;
}

export async function deleteAttachmentFile(
  slug: string,
  filename: string,
): Promise<boolean> {
  if (cachedMode !== "disk") return false;
  try {
    const res = await fetch(
      `/api/graphs/${encodeURIComponent(slug)}/attachments/${encodeURIComponent(filename)}`,
      { method: "DELETE" },
    );
    return res.ok;
  } catch {
    return false;
  }
}
