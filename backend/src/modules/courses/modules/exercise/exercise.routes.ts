import { Router } from "express";
import { authMiddleware } from "../../../../middleware/authenticate.ts";
import { requirePermission } from "../../../../middleware/require-permission.ts";
import { asyncHandler } from "../../../../utils/async-handler.ts";
import {
  attachExerciseController,
  createExerciseQuestionController,
  deleteExerciseController,
  listLessonExerciseQuestionsController,
  listExerciseQuestionsController,
  listExerciseTypesController,
  myExerciseAttemptsController,
  publishExerciseController,
  recommendExerciseTypeController,
  startExerciseAttemptController,
  submitExerciseAttemptController,
  updateExerciseController,
} from "./exercise.controller.ts";

export const exerciseRouter = Router();

exerciseRouter.get("/exercise-types", authMiddleware, requirePermission("exercise.view"), asyncHandler(listExerciseTypesController));
exerciseRouter.patch("/exercises/:exerciseId", authMiddleware, requirePermission("exercise.edit"), asyncHandler(updateExerciseController));
exerciseRouter.post("/exercises/:exerciseId/publish", authMiddleware, requirePermission("exercise.publish"), asyncHandler(publishExerciseController));
exerciseRouter.delete("/exercises/:exerciseId", authMiddleware, requirePermission("exercise.delete"), asyncHandler(deleteExerciseController));
exerciseRouter.post("/exercises/:exerciseId/questions", authMiddleware, requirePermission("exercise.edit"), asyncHandler(createExerciseQuestionController));
exerciseRouter.get("/exercises/:exerciseId/questions", authMiddleware, requirePermission("exercise.edit"), asyncHandler(listExerciseQuestionsController));
exerciseRouter.get("/lessons/:lessonId/exercises/:exerciseId/questions", authMiddleware, requirePermission("exercise.view"), asyncHandler(listLessonExerciseQuestionsController));
exerciseRouter.post("/lessons/:lessonId/exercises/:exerciseId/attach", authMiddleware, requirePermission("exercise.edit"), asyncHandler(attachExerciseController));
exerciseRouter.post("/lessons/:lessonId/exercises/:exerciseId/attempts", authMiddleware, requirePermission("exercise.view"), asyncHandler(startExerciseAttemptController));
exerciseRouter.post("/exercise-attempts/:attemptId/submit", authMiddleware, requirePermission("exercise.view"), asyncHandler(submitExerciseAttemptController));
exerciseRouter.get("/exercise-attempts/me", authMiddleware, requirePermission("exercise.view"), asyncHandler(myExerciseAttemptsController));
exerciseRouter.get("/lessons/:lessonId/recommended-exercise-type", authMiddleware, requirePermission("exercise.view"), asyncHandler(recommendExerciseTypeController));
