import { Router } from "express";
import { authMiddleware } from "../../../../middleware/authenticate.ts";
import { requirePermission } from "../../../../middleware/require-permission.ts";
import { asyncHandler } from "../../../../utils/async-handler.ts";
import {
  createCourseModuleController,
  deleteCourseModuleController,
  getCourseModuleController,
  getCourseModulesController,
  publishCourseModuleController,
  updateCourseModuleController,
} from "./course-module.controller.ts";
import { lessonsByModuleRouter } from "../lesson/lesson.routes.ts";

import { moveChapterController } from "../../course-outline.controller.ts";

export const courseModulesRouter = Router();
courseModulesRouter.post("/:id/move", authMiddleware, requirePermission("course.module.edit"), asyncHandler(moveChapterController));
courseModulesRouter.use("/:moduleId/lessons", lessonsByModuleRouter);
courseModulesRouter.get(
  "/:id",
  authMiddleware,
  requirePermission("course.module.view"),
  asyncHandler(getCourseModuleController),
);
courseModulesRouter.patch(
  "/:id",
  authMiddleware,
  requirePermission("course.module.edit"),
  asyncHandler(updateCourseModuleController),
);
courseModulesRouter.post(
  "/:id/publish",
  authMiddleware,
  requirePermission("course.module.edit"),
  asyncHandler(publishCourseModuleController),
);
courseModulesRouter.delete(
  "/:id",
  authMiddleware,
  requirePermission("course.module.delete"),
  asyncHandler(deleteCourseModuleController),
);

export const courseModulesByCourseRouter = Router({ mergeParams: true });
courseModulesByCourseRouter.post(
  "/",
  authMiddleware,
  requirePermission("course.module.create"),
  asyncHandler(createCourseModuleController),
);
courseModulesByCourseRouter.get(
  "/",
  authMiddleware,
  requirePermission("course.module.view"),
  asyncHandler(getCourseModulesController),
);
