import type { Response } from "express";
import { AppError } from "../../../../errors/app-error.ts";
import type { AuthRequest } from "../../../../middleware/authenticate.ts";
import { getLessonProgress, getMyLessonProgress, updateLessonProgress } from "../../course-enrollment-access.service.ts";
import { lessonProgressSchema } from "../../course-lifecycle.validation.ts";

export async function getLessonProgressController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  if (typeof req.params.lessonId !== "string") throw new AppError(400, "Invalid lesson id");
  res.status(200).json(await getLessonProgress(req.user.id, req.params.lessonId));
}

export async function updateLessonProgressController(req: AuthRequest, res: Response) {
  const parsed = lessonProgressSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  if (!req.user) throw new AppError(401, "Unauthorized");
  if (typeof req.params.lessonId !== "string") throw new AppError(400, "Invalid lesson id");
  res.status(200).json(await updateLessonProgress(req.user.id, req.params.lessonId, parsed.data.progress));
}

export async function myLessonProgressController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await getMyLessonProgress(req.user.id));
}
