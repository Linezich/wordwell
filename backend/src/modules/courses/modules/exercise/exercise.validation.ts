import { z } from "zod";

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() => z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.null(),
  z.array(jsonValueSchema),
  z.record(z.string(), jsonValueSchema),
]));

export const exerciseTypeCodeSchema = z.enum([
  "MULTIPLE_CHOICE",
  "FILL_BLANK",
  "MATCHING",
  "TRANSLATION",
  "LISTENING",
]);

const exerciseCategorySchema = z.enum(["VOCABULARY", "LISTENING", "SPEAKING", "GRAMMAR", "TRANSLATION"]);
const exerciseTypeOrLegacyCategorySchema = z.union([exerciseTypeCodeSchema, exerciseCategorySchema]);

function safeHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const exerciseSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  type: exerciseTypeOrLegacyCategorySchema,
  exerciseTypeCode: exerciseTypeCodeSchema.optional(),
  difficulty: z.string().trim().min(1).max(40).default("BEGINNER"),
  order: z.number().int().nonnegative().optional(),
  data: z.record(z.string(), jsonValueSchema).default({}),
});

export const updateExerciseSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  type: exerciseTypeOrLegacyCategorySchema.optional(),
  exerciseTypeCode: exerciseTypeCodeSchema.optional(),
  difficulty: z.string().trim().min(1).max(40).optional(),
  status: z.enum(["DRAFT", "ARCHIVED"]).optional(),
  order: z.number().int().nonnegative().optional(),
  data: z.record(z.string(), jsonValueSchema).optional(),
}).refine((value) => Object.keys(value).length > 0);

export const exerciseQuestionSchema = z.object({
  question: z.string().trim().min(1).max(4000),
  questionType: exerciseTypeCodeSchema,
  answerConfig: z.record(z.string(), jsonValueSchema).default({}),
  correctAnswer: jsonValueSchema,
  order: z.number().int().nonnegative(),
}).superRefine((value, context) => {
  if (value.questionType === "MULTIPLE_CHOICE") {
    const options = value.answerConfig.options;
    if (!Array.isArray(options) || options.length < 2) {
      context.addIssue({ code: "custom", message: "Multiple choice questions need at least two options", path: ["answerConfig", "options"] });
    } else if (!options.some((option) => JSON.stringify(option) === JSON.stringify(value.correctAnswer))) {
      context.addIssue({ code: "custom", message: "Correct answer must match one of the options", path: ["correctAnswer"] });
    }
  }
  if (value.questionType === "MATCHING") {
    const pairs = value.answerConfig.pairs;
    if (!Array.isArray(pairs) || pairs.length < 1) {
      context.addIssue({ code: "custom", message: "Matching questions need at least one pair", path: ["answerConfig", "pairs"] });
    }
  }
  const audioUrl = value.answerConfig.audioUrl;
  if (audioUrl !== undefined &&
    (typeof audioUrl !== "string" || audioUrl.length > 2048 || !safeHttpsUrl(audioUrl))) {
    context.addIssue({ code: "custom", message: "Audio must use a valid HTTPS URL", path: ["answerConfig", "audioUrl"] });
  }
});

export const attachExerciseSchema = z.object({
  order: z.number().int().nonnegative().optional(),
});

export const submitExerciseAttemptSchema = z.object({
  answers: z.array(z.object({
    questionId: z.string().uuid(),
    answer: jsonValueSchema,
  })).min(1),
}).superRefine((value, context) => {
  const questionIds = value.answers.map(({ questionId }) => questionId);
  if (new Set(questionIds).size !== questionIds.length) {
    context.addIssue({ code: "custom", message: "Each question can only be answered once", path: ["answers"] });
  }
});
