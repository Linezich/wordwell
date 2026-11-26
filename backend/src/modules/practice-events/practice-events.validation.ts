
import { z } from "zod";

const confidenceSchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
const responseSchema = z.string().trim().max(2000);

// Version 1 payloads:
// RECOGNITION: { correct, confidence? }
// RECALL: { correct, response?, confidence? }
// TRANSLATION: { correct, response }
// LISTENING: { correct, response? }
// PRONUNCIATION: { selfAssessment, response? }

const eventFields = {
  wordId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
  payloadVersion: z.literal(1).default(1),
};

export const PRACTICE_ACTIVITY_TYPES = [
  "RECOGNITION",
  "RECALL",
  "TRANSLATION",
  "LISTENING",
  "PRONUNCIATION",
] as const;

export const createPracticeEventSchema = z.discriminatedUnion(
  "activityType",
  [
    z.object({
      ...eventFields,
      activityType: z.literal("RECOGNITION"),
      result: z.object({
        correct: z.boolean(),
        confidence: confidenceSchema.optional(),
      }).strict(),
    }),

    z.object({
      ...eventFields,
      activityType: z.literal("RECALL"),
      result: z.object({
        correct: z.boolean(),
        response: responseSchema.optional(),
        confidence: confidenceSchema.optional(),
      }).strict(),
    }),

    z.object({
      ...eventFields,
      activityType: z.literal("TRANSLATION"),
      result: z.object({
        correct: z.boolean(),
        response: responseSchema,
      }).strict(),
    }),

    z.object({
      ...eventFields,
      activityType: z.literal("LISTENING"),
      result: z.object({
        correct: z.boolean(),
        response: responseSchema.optional(),
      }).strict(),
    }),

    z.object({
      ...eventFields,
      activityType: z.literal("PRONUNCIATION"),
      result: z.object({
        selfAssessment: z.enum([
          "NEEDS_PRACTICE",
          "OK",
          "GOOD",
        ]),
        response: responseSchema.optional(),
      }).strict(),
    }),
  ],
);

const decodedCursorSchema = z.object({
  createdAt: z.string().datetime(),
  id: z.string().uuid(),
});

const cursorSchema = z.string().max(256).transform(
  (value, context) => {
    try {
      const decoded = Buffer.from(value, "base64url").toString("utf8");

      return decodedCursorSchema.parse(JSON.parse(decoded));
    } catch {
      context.addIssue({
        code: "custom",
        message: "Invalid history cursor",
      });

      return z.NEVER;
    }
  },
);

export const practiceEventHistoryQuerySchema = z.object({
  wordId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: cursorSchema.optional(),
});

// Kept for compatibility with any existing code using this schema.
export const practiceEventHistoryQuerySchemame = z.object({
  wordId: z.string().uuid().optional(),
});

// NEW: validates GET /api/practice-events/:eventId
export const practiceEventParamsSchema = z.object({
  eventId: z.string().uuid(),
});

export type CreatePracticeEventInput = z.infer<
  typeof createPracticeEventSchema
>;

export type PracticeEventHistoryQuery = z.infer<
  typeof practiceEventHistoryQuerySchema
>;

export type PracticeEventHistoryQueryme = z.infer<
  typeof practiceEventHistoryQuerySchemame
>;

export type PracticeEventParams = z.infer<
  typeof practiceEventParamsSchema
>;
