import { z } from "zod";

const titleSchema = z.string().trim().min(1);

export const createLessonSchema = z.object({
  title: titleSchema,
  description: z.string().optional(),
  order: z.number().int().positive(),
});

export const updateLessonSchema = z.object({
  title: titleSchema.optional(),
  description: z.string().optional(),
  order: z.number().int().positive().optional(),
}).refine((data) => Object.keys(data).length > 0);

export type CreateLessonInput = z.infer<typeof createLessonSchema>;
export type UpdateLessonInput = z.infer<typeof updateLessonSchema>;
