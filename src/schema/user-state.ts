import { AppearanceSchema, defaults } from "./appearance";
import { z } from "zod";
import { SlugSchema } from "./primitives";

export const TagOverrideSchema = z.object({
  add: z.array(SlugSchema).default([]),
  remove: z.array(SlugSchema).default([]),
});

export const SubjectUserStateSchema = z.object({
  version: z.literal(1).default(1),
  tagEdits: z
    .object({
      terms: z.record(SlugSchema, TagOverrideSchema).default({}),
      extraCategories: z.record(SlugSchema, z.array(SlugSchema)).default({}),
    })
    .default({ terms: {}, extraCategories: {} }),
  journey: z
    .object({
      position: z.number().int().nonnegative().default(0),
      completedConceptIds: z.array(SlugSchema).default([]),
      chapterAnswers: z.record(SlugSchema, z.number().int().nonnegative()).default({}),
    })
    .default({ position: 0, completedConceptIds: [], chapterAnswers: {} }),
});

export const ConnectionViewSchema = z.enum(["list", "paragraph", "diagram"]);

export const PreferencesSchema = z.object({
  version: z.literal(1).default(1),
  appearance: AppearanceSchema.default(defaults).catch(defaults),
  theme: z.enum(["light", "dark", "system"]).default("system"),
  activeGraphSlug: SlugSchema.optional(),
  tourSeen: z.boolean().optional(),
  mapAutoFocus: z.boolean().default(true),
  questionsOpen: z.boolean().default(false),
  expandedSections: z.record(z.string(), z.boolean()).default({}),
  /** How the side panel shows connections. An unknown value falls back without losing the other preferences. */
  connectionView: ConnectionViewSchema.default("list").catch("list"),
  panelWidth: z.number().int().min(260).max(720).optional(),
});

export type TagOverride = z.infer<typeof TagOverrideSchema>;
export type SubjectUserState = z.infer<typeof SubjectUserStateSchema>;
export type ConnectionView = z.infer<typeof ConnectionViewSchema>;
export type Preferences = z.infer<typeof PreferencesSchema>;
