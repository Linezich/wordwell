import { z } from "zod";

export const courseMemberSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["EDITOR", "REVIEWER"]),
});

export const transferOwnershipSchema = z.object({
  userId: z.string().min(1),
});

export const courseRequestSchema = z.object({
  requestedRole: z.enum(["EDITOR", "REVIEWER"]),
});

export const decideCourseRequestSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
});
