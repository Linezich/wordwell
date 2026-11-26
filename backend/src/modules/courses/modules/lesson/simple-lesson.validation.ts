import { z } from "zod";

export const simpleLessonQuestionSchema = z.object({
  prompt: z.string().trim().min(1).max(1000),
  options: z.array(z.string().trim().min(1).max(300)).length(4),
  correctIndex: z.number().int().min(0).max(3),
}).superRefine((question, context) => {
  if (new Set(question.options.map((option) => option.toLocaleLowerCase())).size !== 4) {
    context.addIssue({ code: "custom", path: ["options"], message: "Each option must be different." });
  }
});

const safeHttpsUrl = (value: string) => {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; }
  catch { return false; }
};

export const simpleLessonSchema = z.object({
  baseRevision: z.string().min(1),
  text: z.string().trim().max(20000),
  imageUrl: z.string().trim().max(2048).default("").refine((value) => !value || safeHttpsUrl(value), "Use a valid HTTPS image URL."),
  imageAlt: z.string().trim().max(200).default(""),
  rules: z.array(z.string().trim().min(1).max(1500)).max(12),
  questions: z.array(simpleLessonQuestionSchema).max(10),
  publish: z.boolean().default(false),
}).superRefine((lesson, context) => {
  if (lesson.publish && !lesson.text) context.addIssue({ code: "custom", path: ["text"], message: "Write the lesson text before publishing." });
  if (lesson.imageUrl && !lesson.imageAlt) context.addIssue({ code: "custom", path: ["imageAlt"], message: "Add alt text for the image." });
});
export type SimpleLessonInput = z.infer<typeof simpleLessonSchema>;
