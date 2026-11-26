import { z } from "zod";
import { PartOfSpeech, WordStatus } from "./vocabulary.types.ts";

export const wordIdSchema = z.string().uuid();

export const deleteAllWordsSchema = z.object({
  confirm: z.literal("DELETE_ALL_WORDS"),
});

export type DeleteAllWordsInput = z.infer<typeof deleteAllWordsSchema>;

export const saveWordToInventorySchema = z.object({
  wordId: wordIdSchema,
});

export const inventoryQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const catalogQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  languageId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const adminWordQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(WordStatus).optional(),
  includeArchived: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const knowledgeMapQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const knowledgeMapGroupParamsSchema = z.object({
  group: z.string().trim().min(1).max(40),
});

export type InventoryQuery = z.infer<typeof inventoryQuerySchema>;
export type CatalogQuery = z.infer<typeof catalogQuerySchema>;
export type AdminWordQuery = z.infer<typeof adminWordQuerySchema>;
export type KnowledgeMapQuery = z.infer<typeof knowledgeMapQuerySchema>;


export const createWordSchema =
z.object({

  text:
    z.string()
    .min(1)
    .max(100),


  languageId:
    z.string()
    .uuid(),


  level:
    z.string()
    .trim()
    .max(20)
    .optional(),



  definitions:
    z.array(
      z.object({

        partOfSpeech:
          z.enum(PartOfSpeech),


        meaning:
          z.string()
          .min(1),

      })
    )
    .min(1),



  translations:
    z.array(
      z.object({

        languageId:
          z.string()
          .uuid(),


        text:
          z.string()
          .min(1),

      })
    )
    .optional(),



  examples:
    z.array(
      z.object({

        sentence:
          z.string()
          .min(1),


        translation:
          z.string()
          .optional(),

      })
    )
    .optional(),

});


export type CreateWordInput =
z.infer<typeof createWordSchema>;

export const updateWordSchema = createWordSchema
  .partial()
  .extend({
    text: z.string().trim().min(1).max(100).optional(),
    level: z.string().trim().max(20).nullable().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided",
  });

export type UpdateWordInput = z.infer<typeof updateWordSchema>;
