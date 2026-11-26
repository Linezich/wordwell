import type { Response } from "express";
import { AppError } from "../../../../errors/app-error.ts";
import type { AuthRequest } from "../../../../middleware/authenticate.ts";
import { addLessonWord, createExercise, createLessonBlock, listExercises, listLessonBlocks, listLessonWords } from "./lesson-assets.service.ts";
import { exerciseSchema } from "../exercise/exercise.validation.ts";
import { lessonBlockSchema, lessonWordSchema } from "./lesson-assets.validation.ts";

function param(value: string | string[] | undefined) {
  if (typeof value !== "string") throw new AppError(400, "Invalid lesson id");
  return value;
}

function userId(req: AuthRequest) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  return req.user.id;
}

export async function createLessonBlockController(req: AuthRequest, res: Response) {
  const parsed = lessonBlockSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(201).json(await createLessonBlock(param(req.params.lessonId), parsed.data, userId(req)));
}

export async function listLessonBlocksController(req: AuthRequest, res: Response) {
  res.status(200).json(await listLessonBlocks(param(req.params.lessonId), userId(req)));
}

export async function createExerciseController(req: AuthRequest, res: Response) {
  const parsed = exerciseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(201).json(await createExercise(param(req.params.lessonId), parsed.data, userId(req)));
}

export async function listExercisesController(req: AuthRequest, res: Response) {
  res.status(200).json(await listExercises(param(req.params.lessonId), userId(req)));
}

export async function addLessonWordController(req: AuthRequest, res: Response) {
  const parsed = lessonWordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(201).json(await addLessonWord(param(req.params.lessonId), parsed.data, userId(req)));
}

export async function listLessonWordsController(req: AuthRequest, res: Response) {
  res.status(200).json(await listLessonWords(param(req.params.lessonId), userId(req)));
}
