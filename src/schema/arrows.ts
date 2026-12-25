import { z } from "zod";
import { HexColorSchema, SlugSchema } from "./primitives";

export const ARROW_THICKNESS = { min: 3, max: 32, default: 10 } as const;

/**
 * A drawn arrow between two nodes or groups. It is only part of the picture: it says nothing
 * about how the two relate, which is what relationships are for.
 */
export const ArrowSchema = z.object({
  id: SlugSchema,
  from: SlugSchema,
  to: SlugSchema,
  /** "forward" points at `to`, "backward" points at `from`. */
  direction: z.enum(["forward", "backward", "both", "none"]).default("forward"),
  line: z.enum(["solid", "dotted"]).default("solid"),
  /** Left out, the arrow is curved. */
  shape: z.enum(["curved", "straight"]).optional(),
  /** Left out, the arrow has the default color: white, or a dark version of it in bright mode. */
  color: HexColorSchema.optional(),
  thickness: z.number().min(ARROW_THICKNESS.min).max(ARROW_THICKNESS.max).default(ARROW_THICKNESS.default),
});

export const ArrowsFileSchema = z.object({
  arrows: z.array(ArrowSchema),
});

export type Arrow = z.infer<typeof ArrowSchema>;
export type ArrowDirection = Arrow["direction"];
export type ArrowsFile = z.infer<typeof ArrowsFileSchema>;
