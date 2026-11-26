import { z } from "zod";
import type { Response } from "express";
import type { AuthRequest } from "../../middleware/authenticate.ts";
import { AppError } from "../../errors/app-error.ts";
import { moveChapter, moveLesson } from "./course-outline.service.ts";

const moveSchema = z.object({ direction: z.enum(["up", "down"]), expectedNeighborId: z.string().uuid() });
export async function moveChapterController(req: AuthRequest, res: Response) {
  if (!req.user || typeof req.params.id !== "string") throw new AppError(400, "Invalid chapter request");
  const parsed = moveSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: "Choose a direction and the adjacent chapter.", errors: parsed.error.issues }); return; }
  res.json(await moveChapter(req.params.id, parsed.data, req.user.id));
}
export async function moveLessonController(req: AuthRequest, res: Response) {
  if (!req.user || typeof req.params.id !== "string") throw new AppError(400, "Invalid lesson request");
  const parsed = moveSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: "Choose a direction and the adjacent lesson.", errors: parsed.error.issues }); return; }
  res.json(await moveLesson(req.params.id, parsed.data, req.user.id));
}
