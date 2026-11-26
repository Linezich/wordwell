import { Router } from "express";
import { authMiddleware } from "../../../../middleware/authenticate.ts";
import { requirePermission } from "../../../../middleware/require-permission.ts";
import { asyncHandler } from "../../../../utils/async-handler.ts";
import { addLessonWordController, createExerciseController, createLessonBlockController, listExercisesController, listLessonBlocksController, listLessonWordsController } from "./lesson-assets.controller.ts";

import { getSimpleLessonController, saveSimpleLessonController } from "./simple-lesson.controller.ts";

export const lessonAssetsRouter = Router({ mergeParams: true });
lessonAssetsRouter.post("/:lessonId/blocks", authMiddleware, requirePermission("lesson.edit"), asyncHandler(createLessonBlockController));
lessonAssetsRouter.get("/:lessonId/blocks", authMiddleware, requirePermission("lesson.view"), asyncHandler(listLessonBlocksController));
lessonAssetsRouter.post("/:lessonId/exercises", authMiddleware, requirePermission("exercise.create"), asyncHandler(createExerciseController));
lessonAssetsRouter.get("/:lessonId/exercises", authMiddleware, requirePermission("exercise.view"), asyncHandler(listExercisesController));
lessonAssetsRouter.post("/:lessonId/vocabulary", authMiddleware, requirePermission("lesson.edit"), asyncHandler(addLessonWordController));
lessonAssetsRouter.get("/:lessonId/vocabulary", authMiddleware, requirePermission("lesson.view"), asyncHandler(listLessonWordsController));

lessonAssetsRouter.get("/:lessonId/content", authMiddleware, requirePermission("lesson.edit"), asyncHandler(getSimpleLessonController));
lessonAssetsRouter.put("/:lessonId/content", authMiddleware, requirePermission("lesson.edit"), asyncHandler(saveSimpleLessonController));
