import { z } from "zod";

export const usersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const userStatusParamsSchema = z.object({
  userId: z.string().uuid("Invalid user ID"),
});

export const updateUserStatusSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
});

export const myWordParamsSchema = z.object({ wordId: z.string().uuid("Invalid word ID") });

export const myWordPreferencesSchema = z.object({
  importance: z.number().int().min(1).max(5).nullable().optional(),
  usefulness: z.number().int().min(1).max(5).nullable().optional(),
  wantsToLearn: z.boolean().nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, "At least one preference must be provided");

export const myWordFamiliaritySchema = z.object({ known: z.boolean() });
export const myWordLearningStatusSchema = z.object({ status: z.enum(["NOT_REVIEWED", "ALREADY_KNOW", "LEARNING"]) });

const personalTextField = z.string().trim().max(5000).nullable().optional();
export const myWordNotesSchema = z.object({
  notes: personalTextField,
  mnemonic: personalTextField,
}).refine((value) => Object.keys(value).length > 0, "At least one notes field must be provided");
export const deleteAllWordsSchema = z.object({
  confirm: z.literal("DELETE_ALL_WORDS"),
});

export type DeleteAllWordsInput = z.infer<typeof deleteAllWordsSchema>;
export type UsersQuery = z.infer<typeof usersQuerySchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type MyWordParams = z.infer<typeof myWordParamsSchema>;
export type MyWordPreferencesInput = z.infer<typeof myWordPreferencesSchema>;
export type MyWordFamiliarityInput = z.infer<typeof myWordFamiliaritySchema>;
export type MyWordLearningStatusInput = z.infer<typeof myWordLearningStatusSchema>;
export type MyWordNotesInput = z.infer<typeof myWordNotesSchema>;
