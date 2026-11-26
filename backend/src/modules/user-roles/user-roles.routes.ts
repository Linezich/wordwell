import {
  Router,
} from "express";

import {
  authMiddleware,
} from "../../middleware/authenticate.ts";

import {
  requirePermission,
} from "../../middleware/require-permission.ts";

import {
  asyncHandler,
} from "../../utils/async-handler.ts";

import {
  assignUserRoleController,
  listUserRolesController,
  removeUserRoleController,
} from "./user-roles.controller.ts";
import { myCoursesController } from "../courses/course-lifecycle.controller.ts";
import { myLessonProgressController } from "../courses/modules/lesson/lesson-progress.controller.ts";

const router =
  Router();

router.get("/me/courses", authMiddleware, requirePermission("course.view"), asyncHandler(myCoursesController));
router.get("/me/lesson-progress", authMiddleware, requirePermission("lesson.view"), asyncHandler(myLessonProgressController));

router.get(
  "/:userId/roles",
  authMiddleware,
  requirePermission("roles.view"),
  asyncHandler(
    listUserRolesController,
  ),
);

router.post(
  "/:userId/roles",
  authMiddleware,
  requirePermission("roles.assign"),
  asyncHandler(
    assignUserRoleController,
  ),
);

router.delete(
  "/:userId/roles/:roleId",
  authMiddleware,
  requirePermission("roles.assign"),
  asyncHandler(
    removeUserRoleController,
  ),
);

export default router;
