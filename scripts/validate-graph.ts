import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { z } from "zod";
import {
  ArrowsFileSchema,
  ConceptsFileSchema,
  getSourceUrl,
  LayoutFileSchema,
  LearningPathFileSchema,
  QuestionsFileSchema,
  RelationshipsFileSchema,
  SubjectSchema,
  TaxonomyFileSchema,
  validateDataset,
  type DatasetBundle,
  type Subgroup,
  type ValidationIssue,
} from "../src/schema/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const DEMO_DIR = path.join(REPO_ROOT, "demo");
const DATA_DIR = process.env.KG_DATA_DIR
  ? path.resolve(process.env.KG_DATA_DIR)
  : path.join(os.homedir(), ".knowledge-graph");
const LOCAL_GRAPHS_DIR = path.join(DATA_DIR, "graphs");

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function listSubdirs(dir: string): Promise<string[]> {
  if (!(await pathExists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => path.join(dir, e.name))
    .sort();
}

async function resolveTargets(args: string[]): Promise<string[]> {
  if (args.length === 0) {
    const demoTargets = await listSubdirs(DEMO_DIR);
    const localTargets = await listSubdirs(LOCAL_GRAPHS_DIR);
    return [...demoTargets, ...localTargets];
  }

  const resolved: string[] = [];
  for (const arg of args) {
    const asPath = path.resolve(arg);
    if (await pathExists(asPath)) {
      resolved.push(asPath);
      continue;
    }
    const localCandidate = path.join(LOCAL_GRAPHS_DIR, arg);
    if (await pathExists(localCandidate)) {
      resolved.push(localCandidate);
      continue;
    }
    const demoCandidate = path.join(DEMO_DIR, arg);
    if (await pathExists(demoCandidate)) {
      resolved.push(demoCandidate);
      continue;
    }
    throw new Error(
      `Dataset "${arg}" not found at "${asPath}", "${localCandidate}", or "${demoCandidate}".`,
    );
  }
  return resolved;
}

async function readAndParse<T>(
  dir: string,
  filename: string,
  schema: z.ZodType<T>,
  required: boolean,
  issues: ValidationIssue[],
): Promise<T | undefined> {
  const fullPath = path.join(dir, filename);
  if (!(await pathExists(fullPath))) {
    if (required) {
      issues.push({
        severity: "error",
        code: "MISSING_FILE",
        file: filename,
        message: `Required file "${filename}" is missing.`,
      });
    }
    return undefined;
  }

  let raw: unknown;
  try {
    const text = await fs.readFile(fullPath, "utf8");
    raw = JSON.parse(text);
  } catch (err) {
    issues.push({
      severity: "error",
      code: "INVALID_JSON",
      file: filename,
      message: `Failed to parse JSON: ${err instanceof Error ? err.message : String(err)}`,
    });
    return undefined;
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const loc = issue.path.length ? issue.path.join(".") : "(root)";
      issues.push({
        severity: "error",
        code: "SCHEMA_VALIDATION",
        file: filename,
        message: `${loc}: ${issue.message}`,
      });
    }
    return undefined;
  }

  return parsed.data;
}

async function checkUrls(bundle: DatasetBundle): Promise<ValidationIssue[]> {
  const issues: ValidationIssue[] = [];
  const urlToOwners = new Map<string, string[]>();

  const recordUrl = (url: string | null, owner: string) => {
    if (!url) return;
    const list = urlToOwners.get(url) ?? [];
    list.push(owner);
    urlToOwners.set(url, list);
  };

  for (const concept of bundle.concepts.concepts) {
    for (const source of concept.sources) {
      recordUrl(getSourceUrl(source), concept.id);
    }
  }

  const walkGroups = (groups: Subgroup[] | undefined) => {
    if (!groups) return;
    for (const g of groups) {
      for (const source of g.sources ?? []) {
        recordUrl(getSourceUrl(source), g.id);
      }
      walkGroups(g.subgroups);
    }
  };
  walkGroups(bundle.subject.groups);

  for (const rel of bundle.relationships.relationships) {
    for (const source of rel.sources ?? []) {
      recordUrl(getSourceUrl(source), `${rel.from}->${rel.to}`);
    }
  }

  const entries = [...urlToOwners.entries()];
  const concurrency = 6;
  let idx = 0;

  async function worker() {
    while (idx < entries.length) {
      const [url, conceptIds] = entries[idx++];
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10_000);
        let res = await fetch(url, {
          method: "HEAD",
          redirect: "follow",
          signal: controller.signal,
        });
        if (res.status === 405 || res.status === 403) {
          res = await fetch(url, {
            method: "GET",
            redirect: "follow",
            signal: controller.signal,
          });
        }
        clearTimeout(timer);
        if (!res.ok) {
          issues.push({
            severity: "warning",
            code: "URL_UNREACHABLE",
            file: "concepts.json",
            message: `HTTP ${res.status} for ${url} (used by: ${conceptIds.join(", ")})`,
          });
        }
      } catch (err) {
        issues.push({
          severity: "warning",
          code: "URL_CHECK_FAILED",
          file: "concepts.json",
          message: `Request failed for ${url} (${err instanceof Error ? err.message : String(err)})`,
        });
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return issues;
}

async function validateDirectory(dir: string, verifyUrls: boolean): Promise<boolean> {
  const folderName = path.basename(dir);
  const schemaIssues: ValidationIssue[] = [];

  const subject = await readAndParse(dir, "subject.json", SubjectSchema, true, schemaIssues);
  const concepts = await readAndParse(dir, "concepts.json", ConceptsFileSchema, true, schemaIssues);
  const relationships = await readAndParse(
    dir,
    "relationships.json",
    RelationshipsFileSchema,
    true,
    schemaIssues,
  );
  const taxonomy = await readAndParse(dir, "taxonomy.json", TaxonomyFileSchema, true, schemaIssues);
  const learningPath = await readAndParse(
    dir,
    "learning-path.json",
    LearningPathFileSchema,
    false,
    schemaIssues,
  );
  const layout = await readAndParse(dir, "layout.json", LayoutFileSchema, false, schemaIssues);
  const questions = await readAndParse(dir, "questions.json", QuestionsFileSchema, false, schemaIssues);
  const arrows = await readAndParse(dir, "arrows.json", ArrowsFileSchema, false, schemaIssues);

  const label = path.relative(REPO_ROOT, dir).startsWith("..") ? dir : path.relative(REPO_ROOT, dir);

  if (schemaIssues.length > 0 || !subject || !concepts || !relationships || !taxonomy) {
    console.error(`\n✗ ${label} — schema errors (${schemaIssues.length}):`);
    for (const issue of schemaIssues) {
      console.error(`  [ERROR] ${issue.file} (${issue.code}): ${issue.message}`);
    }
    return false;
  }

  const bundle: DatasetBundle = {
    subject,
    concepts,
    relationships,
    taxonomy,
    learningPath,
    layout,
    questions,
    arrows,
  };

  const result = validateDataset(bundle, { expectedSlug: folderName });
  const urlIssues = verifyUrls ? await checkUrls(bundle) : [];
  const allErrors = [...result.errors, ...urlIssues.filter((i) => i.severity === "error")];
  const allWarnings = [...result.warnings, ...urlIssues.filter((i) => i.severity === "warning")];

  const statsSummary = `${result.stats.groups} groups, ${result.stats.concepts} concepts, ${result.stats.relationships} relationships, ${result.stats.categories} categories${result.stats.questions ? `, ${result.stats.questions} questions` : ""}${result.stats.chapters ? `, ${result.stats.chapters} chapters` : ""}`;

  if (allErrors.length === 0) {
    console.log(
      `\n✓ ${label} (${subject.title}) — valid (${statsSummary}${allWarnings.length ? `, ${allWarnings.length} warning(s)` : ""})`,
    );
  } else {
    console.error(`\n✗ ${label} (${subject.title}) — ${allErrors.length} error(s), ${allWarnings.length} warning(s)`);
  }

  for (const err of allErrors) {
    console.error(`  [ERROR] ${err.file} (${err.code}): ${err.message}`);
  }
  for (const warn of allWarnings) {
    console.warn(`  [WARN]  ${warn.file} (${warn.code}): ${warn.message}`);
  }

  return allErrors.length === 0;
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const verifyUrls = rawArgs.includes("--check-urls");
  const targetArgs = rawArgs.filter((a) => !a.startsWith("--"));

  const targets = await resolveTargets(targetArgs);
  if (targets.length === 0) {
    console.log("No datasets found in demo/ or ~/.knowledge-graph/graphs/.");
    process.exit(0);
  }

  let allOk = true;
  for (const dir of targets) {
    const ok = await validateDirectory(dir, verifyUrls);
    if (!ok) allOk = false;
  }

  if (!allOk) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
