import { z } from "zod";
import { PartOfSpeech } from "../vocabulary.types.ts";

function safeHttpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}

const definition = z.object({
  id: z.string().uuid(),
  partOfSpeech: z.enum(PartOfSpeech),
  meaning: z.string().trim().max(4000),
});
const option = z.object({ id: z.string().uuid(), text: z.string().trim().max(2000) });
const ipa = z.string().trim().max(100).transform((value) => {
  const body = value.replace(/^\/+|\/+$/g, "").trim();
  return body ? `/${body}/` : "";
});
export const authoringContentSchema = z.object({
  text: z.string().trim().min(1).max(100),
  languageId: z.string().uuid(),
  level: z.string().trim().max(20).nullable().default(null),
  pronunciation: z.object({
    us: ipa.default(""),
    uk: ipa.default(""),
  }).default({ us: "", uk: "" }),
  imageUrl: z.string().trim().max(2048).default("").refine((value) => !value || safeHttpsUrl(value), "Use a valid HTTPS image URL."),
  imageAlt: z.string().trim().max(200).default(""),
  definitions: z.array(definition).max(30),
  translations: z.array(z.object({ languageId: z.string().uuid(), text: z.string().trim().max(2000) })).max(50),
  examples: z.array(z.object({ sentence: z.string().trim().max(4000), translation: z.string().trim().max(4000) })).max(50),
  categoryIds: z.array(z.string().uuid()).max(20).default([]),
  questions: z.array(z.object({
    id: z.string().uuid(),
    type: z.enum(["RECALL", "MEANING_CHOICE", "REVERSE_CHOICE"]),
    definitionId: z.string().uuid().nullable().default(null),
    prompt: z.string().trim().max(4000),
    hint: z.string().trim().max(2000),
    explanation: z.string().trim().max(4000),
    enabled: z.boolean(),
    options: z.array(option).max(4),
    correctOptionId: z.string().uuid().nullable().default(null),
  })).max(50),
}).superRefine((value, ctx) => {
  if (value.imageUrl && !value.imageAlt) ctx.addIssue({ code: "custom", path: ["imageAlt"], message: "Add alt text for the image." });
  function unique(ids: string[], path: (string | number)[]) {
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path, message: "IDs must be unique." });
  }
  unique(value.definitions.map((d) => d.id), ["definitions"]);
  unique(value.categoryIds, ["categoryIds"]);
  unique(value.questions.map((q) => q.id), ["questions"]);
  value.questions.forEach((q, i) => unique(q.options.map((o) => o.id), ["questions", i, "options"]));
});
export const saveAuthoringSchema = z.object({
  baseRevisionId: z.string().uuid().nullable(),
  content: authoringContentSchema,
});
export const createPersonalVocabularySchema = z.object({
  content: authoringContentSchema,
  visibility: z.enum(["PUBLIC", "PRIVATE"]).default("PUBLIC"),
});
export const publishAuthoringSchema = z.object({ revisionId: z.string().uuid() });
export const checkVocabularyAnswerSchema = z.object({
  revisionId: z.string().uuid(),
  questionId: z.string().uuid(),
  optionId: z.string().uuid().optional(),
  selfAssessment: z.boolean().optional(),
  idempotencyKey: z.string().uuid().optional(),
});
export type AuthoringContent = z.infer<typeof authoringContentSchema>;
export type SaveAuthoringInput = z.infer<typeof saveAuthoringSchema>;
export type CheckVocabularyAnswerInput = z.infer<typeof checkVocabularyAnswerSchema>;

export function publicationIssues(content: AuthoringContent) {
  const issues: Array<{ path: (string | number)[]; message: string }> = [];
  const add = (path: (string | number)[], message: string) => issues.push({ path, message });
  if (!content.definitions.length) add(["definitions"], "Add at least one meaning.");
  content.definitions.forEach((d, i) => { if (!d.meaning) add(["definitions", i, "meaning"], "Enter a meaning."); });
  content.translations.forEach((t, i) => { if (!t.text) add(["translations", i, "text"], "Enter a translation or remove this row."); });
  content.examples.forEach((e, i) => { if (!e.sentence) add(["examples", i, "sentence"], "Enter a sentence or remove this row."); });
  content.questions.forEach((q, i) => {
    if (!q.enabled) return;
    const target = content.definitions.find((d) => d.id === q.definitionId);
    if (!target?.meaning) add(["questions", i, "definitionId"], "Choose a meaning for this question.");
    if (q.type === "RECALL") return;
    if (q.options.length !== 4) add(["questions", i, "options"], "Provide exactly four options.");
    if (q.options.some((o) => !o.text)) add(["questions", i, "options"], "Fill in all four options.");
    const keys = q.options.map((o) => o.text.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim());
    if (new Set(keys).size !== keys.length) add(["questions", i, "options"], "Options must be distinct.");
    if (!q.options.some((o) => o.id === q.correctOptionId)) add(["questions", i, "correctOptionId"], "Select the correct answer.");
  });
  return issues;
}
