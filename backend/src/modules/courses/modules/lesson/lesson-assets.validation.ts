import { z } from "zod";

function safeHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const lessonBlockSchema = z.object({
  type: z.enum(["TEXT", "RULE", "IMAGE", "VIDEO", "AUDIO", "VOCABULARY_LIST"]),
  content: z.string().trim().min(1).max(20_000),
  order: z.number().int().nonnegative(),
}).superRefine((block, context) => {
  if (!["IMAGE", "VIDEO", "AUDIO"].includes(block.type)) return;

  let source = block.content;
  if (block.type === "IMAGE" && block.content.startsWith("{")) {
    try {
      const image = JSON.parse(block.content) as { url?: unknown };
      if (!image || typeof image !== "object" || typeof image.url !== "string") {
        throw new Error("Invalid image block");
      }
      source = image.url;
    } catch {
      context.addIssue({ code: "custom", path: ["content"], message: "Image blocks need a valid HTTPS URL." });
      return;
    }
  }

  if (source.length > 2048 || !safeHttpsUrl(source)) {
    context.addIssue({ code: "custom", path: ["content"], message: "Media blocks need a valid HTTPS URL." });
  }
});

export const lessonWordSchema = z.object({
  wordId: z.string().min(1),
  order: z.number().int().nonnegative(),
});
