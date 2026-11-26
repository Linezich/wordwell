import type { Response } from "express";
import { AppError } from "../../../../errors/app-error.ts";
import type { AuthRequest } from "../../../../middleware/authenticate.ts";
import type { z } from "zod";
import {
  attachExerciseToLesson,
  createExerciseQuestion,
  deleteExercise,
  getMyExerciseAttempts,
  listExerciseQuestions,
  listLessonExerciseQuestions,
  listExerciseTypes,
  publishExercise,
  recommendExerciseType,
  startExerciseAttempt,
  submitExerciseAttempt,
  updateExercise,
} from "./exercise.service.ts";
import {
  attachExerciseSchema,
  exerciseQuestionSchema,
  submitExerciseAttemptSchema,
  updateExerciseSchema,
} from "./exercise.validation.ts";

function param(value: string | string[] | undefined, label: string) {
  if (typeof value !== "string") throw new AppError(400, `Invalid ${label}`);
  return value;
}

function userId(req: AuthRequest) {
  if (!req.user) throw new AppError(401, "Unauthorized");
  return req.user.id;
}

function validateBody<T>(schema: z.ZodType<T>, body: unknown, res: Response): T | null {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return null;
  }
  return parsed.data;
}

export async function listExerciseTypesController(_req: AuthRequest, res: Response) {
  res.status(200).json(await listExerciseTypes());
}

export async function attachExerciseController(req: AuthRequest, res: Response) {
  const data = validateBody(attachExerciseSchema, req.body ?? {}, res);
  if (!data) return;
  res.status(201).json(await attachExerciseToLesson(
    param(req.params.lessonId, "lesson id"),
    param(req.params.exerciseId, "exercise id"),
    data,
    userId(req),
  ));
}

export async function updateExerciseController(req: AuthRequest, res: Response) {
  const data = validateBody(updateExerciseSchema, req.body, res);
  if (!data) return;
  res.status(200).json(await updateExercise(
    param(req.params.exerciseId, "exercise id"), data, userId(req),
  ));
}

export async function deleteExerciseController(req: AuthRequest, res: Response) {
  res.status(200).json(await deleteExercise(
    param(req.params.exerciseId, "exercise id"), userId(req),
  ));
}

export async function publishExerciseController(req: AuthRequest, res: Response) {
  res.status(200).json(await publishExercise(
    param(req.params.exerciseId, "exercise id"), userId(req),
  ));
}

export async function createExerciseQuestionController(req: AuthRequest, res: Response) {
  const data = validateBody(exerciseQuestionSchema, req.body, res);
  if (!data) return;
  res.status(201).json(await createExerciseQuestion(
    param(req.params.exerciseId, "exercise id"), data, userId(req),
  ));
}

export async function listExerciseQuestionsController(req: AuthRequest, res: Response) {
  res.status(200).json(await listExerciseQuestions(
    param(req.params.exerciseId, "exercise id"), userId(req),
  ));
}

export async function listLessonExerciseQuestionsController(req: AuthRequest, res: Response) {
  res.status(200).json(await listLessonExerciseQuestions(
    param(req.params.lessonId, "lesson id"),
    param(req.params.exerciseId, "exercise id"),
    userId(req),
  ));
}

export async function startExerciseAttemptController(req: AuthRequest, res: Response) {
  res.status(201).json(await startExerciseAttempt(
    param(req.params.lessonId, "lesson id"),
    param(req.params.exerciseId, "exercise id"),
    userId(req),
  ));
}

export async function submitExerciseAttemptController(req: AuthRequest, res: Response) {
  const data = validateBody(submitExerciseAttemptSchema, req.body, res);
  if (!data) return;
  res.status(200).json(await submitExerciseAttempt(
    param(req.params.attemptId, "attempt id"), userId(req), data,
  ));
}

export async function myExerciseAttemptsController(req: AuthRequest, res: Response) {
  res.status(200).json(await getMyExerciseAttempts(userId(req)));
}

export async function recommendExerciseTypeController(req: AuthRequest, res: Response) {
  res.status(200).json(await recommendExerciseType(
    param(req.params.lessonId, "lesson id"), userId(req),
  ));
}
