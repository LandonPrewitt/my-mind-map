import { z } from "zod";
import { AttachmentSchema, HexColorSchema, SlugSchema, SourceSchema, VisualsSchema } from "./primitives";
import { NodeMeaningSchema, type NodeMeaning, NoteSchema, StudyQuestionSchema } from "./concepts";

/** How a person shaped a group on this map. Like its position, this is not shared with other maps. */
const handShape = {
  /** Its contents stay where they were put, instead of being tidied when nodes come and go. */
  arranged: z.literal(true).optional(),
  /** The size its box was dragged to. It still grows when its contents need more room. */
  size: z.object({ width: z.number().finite().positive(), height: z.number().finite().positive() }).optional(),
};
type HandShape = { arranged?: true; size?: { width: number; height: number } };

export type Subgroup = {
  color?: string;
  id: string;
  /** Same id on every map that uses this node; see engine/sharedNodes.ts. */
  sharedId?: string;
  meaning?: NodeMeaning;
  name: string;
  aliases?: string[];
  definition?: string;
  studyQuestion?: z.infer<typeof StudyQuestionSchema>;
  qa?: z.infer<typeof StudyQuestionSchema>[];
  notes?: z.infer<typeof NoteSchema>[];
  sources?: z.infer<typeof SourceSchema>[];
  attachments?: z.infer<typeof AttachmentSchema>[];
  visuals?: string[];
  parentTags?: string[];
  subgroups?: Subgroup[];
} & HandShape;

export const SubgroupSchema: z.ZodType<Subgroup> = z.lazy(() =>
  z.object({
    id: SlugSchema,
    sharedId: SlugSchema.optional(),
    color: HexColorSchema.optional(),
    meaning: NodeMeaningSchema.optional(),
    name: z.string().min(1),
    aliases: z.array(z.string().min(1)).optional(),
    definition: z.string().optional(),
    studyQuestion: StudyQuestionSchema.optional(),
    qa: z.array(StudyQuestionSchema).optional(),
    notes: z.array(NoteSchema).optional(),
    sources: z.array(SourceSchema).optional(),
    attachments: z.array(AttachmentSchema).optional(),
    visuals: VisualsSchema.optional(),
    parentTags: z.array(SlugSchema).optional(),
    subgroups: z.array(SubgroupSchema).optional(),
    ...handShape,
  }),
);

export const GroupSchema = z.object({
  id: SlugSchema,
  sharedId: SlugSchema.optional(),
  meaning: NodeMeaningSchema.optional(),
  name: z.string().min(1),
  color: HexColorSchema.optional(),
  aliases: z.array(z.string().min(1)).optional(),
  definition: z.string().optional(),
  studyQuestion: StudyQuestionSchema.optional(),
  qa: z.array(StudyQuestionSchema).optional(),
  notes: z.array(NoteSchema).optional(),
  sources: z.array(SourceSchema).optional(),
  attachments: z.array(AttachmentSchema).optional(),
  visuals: VisualsSchema.optional(),
  parentTags: z.array(SlugSchema).optional(),
  subgroups: z.array(SubgroupSchema).optional(),
  ...handShape,
});

export const SubjectSchema = z.object({
  schemaVersion: z.literal(1),
  slug: SlugSchema,
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  scope: z.string().min(1),
  omissions: z.array(z.string().min(1)).default([]),
  learningGoals: z.array(z.string().min(1)).min(1),
  defaultConceptId: SlugSchema.optional(),
  groups: z.array(GroupSchema),
});

export type Group = z.infer<typeof GroupSchema>;
export type Subject = z.infer<typeof SubjectSchema>;
