import {
  ArrowsFileSchema,
  ConceptsFileSchema,
  LayoutFileSchema,
  LearningPathFileSchema,
  QuestionsFileSchema,
  RelationshipsFileSchema,
  SubjectSchema,
  TaxonomyFileSchema,
  type DatasetBundle,
} from "../schema";

// Bundled fallback for static production builds (demo datasets only)
const bundledDemoFiles = import.meta.glob("/demo/*/*.json", {
  eager: true,
  import: "default",
}) as Record<string, unknown>;

function getBundledDemos(): Map<string, DatasetBundle> {
  const bySlug = new Map<string, Record<string, unknown>>();
  for (const [filePath, data] of Object.entries(bundledDemoFiles)) {
    const match = filePath.match(/\/demo\/([^/]+)\/([^/]+)\.json$/);
    if (!match) continue;
    const [, slug, file] = match;
    const bucket = bySlug.get(slug) ?? {};
    bucket[file] = data;
    bySlug.set(slug, bucket);
  }

  const bundles = new Map<string, DatasetBundle>();
  for (const [slug, files] of bySlug.entries()) {
    if (!files.subject || !files.concepts || !files.relationships || !files.taxonomy) continue;
    bundles.set(slug, {
      subject: SubjectSchema.parse(files.subject),
      concepts: ConceptsFileSchema.parse(files.concepts),
      relationships: RelationshipsFileSchema.parse(files.relationships),
      taxonomy: TaxonomyFileSchema.parse(files.taxonomy),
      learningPath: files["learning-path"]
        ? LearningPathFileSchema.parse(files["learning-path"])
        : undefined,
      layout: files.layout ? LayoutFileSchema.parse(files.layout) : undefined,
      questions: files.questions ? QuestionsFileSchema.parse(files.questions) : undefined,
      ...(files.arrows ? { arrows: ArrowsFileSchema.parse(files.arrows) } : {}),
    });
  }
  return bundles;
}

export const demos = getBundledDemos();
