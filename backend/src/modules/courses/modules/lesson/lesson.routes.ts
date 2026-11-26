import { Router } from "express";
import { authMiddleware } from "../../../../middleware/authenticate.ts";
import { requirePermission } from "../../../../middleware/require-permission.ts";
import { asyncHandler } from "../../../../utils/async-handler.ts";
import { createLessonController, deleteLessonController, getLessonController, getLessonsController, publishLessonController, updateLessonController } from "./lesson.controller.ts";
import { lessonAssetsRouter } from "./lesson-assets.routes.ts";
import { getLessonProgressController, updateLessonProgressController } from "./lesson-progress.controller.ts";

export const lessonsByModuleRouter = Router({ mergeParams: true });
lessonsByModuleRouter.post("/", authMiddleware, requirePermission("lesson.create"), asyncHandler(createLessonController));
lessonsByModuleRouter.get("/", authMiddleware, requirePermission("lesson.view"), asyncHandler(getLessonsController));

import { moveLessonController } from "../../course-outline.controller.ts";

export const lessonsRouter = Router();
lessonsRouter.post("/:id/move", authMiddleware, requirePermission("lesson.edit"), asyncHandler(moveLessonController));
lessonsRouter.use(lessonAssetsRouter);
lessonsRouter.get("/:lessonId/progress", authMiddleware, requirePermission("lesson.view"), asyncHandler(getLessonProgressController));
lessonsRouter.put("/:lessonId/progress", authMiddleware, requirePermission("lesson.view"), asyncHandler(updateLessonProgressController));
lessonsRouter.get("/:id", authMiddleware, requirePermission("lesson.view"), asyncHandler(getLessonController));
lessonsRouter.patch("/:id", authMiddleware, requirePermission("lesson.edit"), asyncHandler(updateLessonController));
lessonsRouter.post("/:id/publish", authMiddleware, requirePermission("lesson.edit"), asyncHandler(publishLessonController));
lessonsRouter.delete("/:id", authMiddleware, requirePermission("lesson.delete"), asyncHandler(deleteLessonController));
