import { z } from "zod";

const titleSchema = z.string().trim().min(1);

export const createCourseModuleSchema = z.object({
  title: titleSchema,
  description: z.string().optional(),
  order: z.number().int().positive(),
});

export const updateCourseModuleSchema = z.object({
  title: titleSchema.optional(),
  description: z.string().optional(),
  order: z.number().int().positive().optional(),
}).refine((data) => Object.keys(data).length > 0);

export type CreateCourseModuleInput = z.infer<typeof createCourseModuleSchema>;
export type UpdateCourseModuleInput = z.infer<typeof updateCourseModuleSchema>;
