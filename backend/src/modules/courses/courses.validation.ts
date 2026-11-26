import {
  z,
} from "zod";


export const createCourseSchema = z.object({

  title: z
    .string()
    .min(3),

  description: z
    .string()
    .optional(),

  level: z
    .string()
    .optional(),

});

export const updateCourseSchema = z.object({
  title: z.string().trim().min(3).optional(),
  description: z.string().optional(),
  level: z.string().optional(),
}).refine((data) => Object.keys(data).length > 0);
