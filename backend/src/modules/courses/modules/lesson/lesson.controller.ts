import type { Response } from "express";
import { AppError } from "../../../../errors/app-error.ts";
import type { AuthRequest } from "../../../../middleware/authenticate.ts";
import { createLessonSchema, updateLessonSchema } from "./lesson.validation.ts";
import { createLesson, deleteLesson, getLesson, getLessons, publishLesson, updateLesson } from "./lesson.service.ts";

function param(value: string | string[] | undefined, label: string) {
  if (typeof value !== "string") throw new AppError(400, `Invalid ${label}`);
  return value;
}

export async function createLessonController(req: AuthRequest, res: Response) {
  const result = createLessonSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ message: "Validation failed", errors: result.error.issues });
    return;
  }
  if (!req.user) throw new AppError(401, "Unauthorized");
  const lesson = await createLesson(param(req.params.moduleId, "module id"), result.data, req.user.id);
  res.status(201).json(lesson);
}

export async function getLessonsController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await getLessons(param(req.params.moduleId, "module id"), req.user.id));
}

export async function getLessonController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await getLesson(param(req.params.id, "lesson id"), req.user.id));
}

export async function updateLessonController(req: AuthRequest, res: Response) {
  const result = updateLessonSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ message: "Validation failed", errors: result.error.issues });
    return;
  }
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await updateLesson(param(req.params.id, "lesson id"), result.data, req.user.id));
}

export async function publishLessonController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await publishLesson(param(req.params.id, "lesson id"), req.user.id));
}

export async function deleteLessonController(req: AuthRequest, res: Response) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  res.status(200).json(await deleteLesson(param(req.params.id, "lesson id"), req.user.id));
}
