import { z } from "zod";
import { AttachmentSchema, SlugSchema, SourceSchema, VisualsSchema } from "./primitives";

export const StudyQuestionSchema = z.object({
  prompt: z.string().min(1),
  answer: z.string().min(1),
  createdAt: z.string().optional(),
});

export const NoteSchema = z.object({
  text: z.string().min(1),
  createdAt: z.string().optional(),
});

/**
 * D03, D04, D06, D07: One canonical entry per concept, referenced by stable id
 * from relationships, taxonomy, learning paths, and learner state.
 */
export const NodeMeaningSchema = z.enum(["concept", "thing"]);
export type NodeMeaning = z.infer<typeof NodeMeaningSchema>;

export const ConceptSchema = z.object({
  id: SlugSchema,
  /** Same id on every map that uses this node; see engine/sharedNodes.ts. */
  sharedId: SlugSchema.optional(),
  meaning: NodeMeaningSchema.optional(),
  name: z.string().min(1),
  aliases: z.array(z.string().min(1)).default([]),
  groupId: SlugSchema.or(z.literal("")), // Empty for a free-standing concept.
  subgroupId: SlugSchema.optional(),
  definition: z.string().default(""),
  /** Legacy single study question (normalized into `qa` at runtime) */
  studyQuestion: StudyQuestionSchema.optional(),
  qa: z.array(StudyQuestionSchema).default([]),
  notes: z.array(NoteSchema).default([]),
  sources: z.array(SourceSchema).default([]),
  attachments: z.array(AttachmentSchema).default([]),
  visuals: VisualsSchema.optional(),
  parentTags: z.array(SlugSchema).default([]),
});

export const ConceptsFileSchema = z.object({
  concepts: z.array(ConceptSchema),
});

export type StudyQuestion = z.infer<typeof StudyQuestionSchema>;
export type NoteItem = z.infer<typeof NoteSchema>;
export type Concept = z.infer<typeof ConceptSchema>;
export type ConceptsFile = z.infer<typeof ConceptsFileSchema>;
