import { z } from "zod";

export const courseAccessConfigurationSchema = z.object({
  visibility: z.enum(["PUBLIC", "PRIVATE", "UNLISTED"]),
  type: z.enum(["FREE", "PREMIUM", "INVITE_ONLY", "PRIVATE"]),
  planId: z.string().uuid().optional(),
}).refine((value) => value.type === "PREMIUM" ? Boolean(value.planId) : !value.planId);

export const lessonProgressSchema = z.object({
  progress: z.number().int().min(0).max(100),
});
