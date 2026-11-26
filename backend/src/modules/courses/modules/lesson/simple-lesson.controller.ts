import type { Response } from "express";
import type { AuthRequest } from "../../../../middleware/authenticate.ts";
import { AppError } from "../../../../errors/app-error.ts";
import { getSimpleLesson, saveSimpleLesson } from "./simple-lesson.service.ts";
import { simpleLessonSchema } from "./simple-lesson.validation.ts";

export async function getSimpleLessonController(req: AuthRequest, res: Response) {
  if (!req.user || typeof req.params.lessonId !== "string") throw new AppError(400, "Invalid lesson request");
  res.set("Cache-Control", "no-store");
  res.json(await getSimpleLesson(req.params.lessonId, req.user.id));
}

export async function saveSimpleLessonController(req: AuthRequest, res: Response) {
  if (!req.user || typeof req.params.lessonId !== "string") throw new AppError(400, "Invalid lesson request");
  const parsed = simpleLessonSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? "Invalid lesson", errors: parsed.error.issues }); return; }
  res.set("Cache-Control", "no-store");
  res.json(await saveSimpleLesson(req.params.lessonId, parsed.data, req.user.id));
}
