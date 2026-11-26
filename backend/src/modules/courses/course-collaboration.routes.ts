import { Router } from "express";
import { authMiddleware } from "../../middleware/authenticate.ts";
import { requirePermission } from "../../middleware/require-permission.ts";
import { asyncHandler } from "../../utils/async-handler.ts";
import { addCourseMemberController, createCourseRequestController, decideCourseRequestController, listCourseMembersController, listCourseRequestsController, removeCourseMemberController, transferCourseOwnershipController } from "./course-collaboration.controller.ts";

export const courseCollaborationRouter = Router();
courseCollaborationRouter.get("/:courseId/members", authMiddleware, requirePermission("course.view"), asyncHandler(listCourseMembersController));
courseCollaborationRouter.post("/:courseId/members", authMiddleware, requirePermission("course.edit"), asyncHandler(addCourseMemberController));
courseCollaborationRouter.delete("/:courseId/members/:userId", authMiddleware, requirePermission("course.edit"), asyncHandler(removeCourseMemberController));
courseCollaborationRouter.patch("/:courseId/owner", authMiddleware, requirePermission("course.edit"), asyncHandler(transferCourseOwnershipController));
courseCollaborationRouter.post("/:courseId/requests", authMiddleware, requirePermission("course.view"), asyncHandler(createCourseRequestController));
courseCollaborationRouter.get("/:courseId/requests", authMiddleware, requirePermission("course.view"), asyncHandler(listCourseRequestsController));

export const courseRequestDecisionRouter = Router();
courseRequestDecisionRouter.patch("/:id", authMiddleware, requirePermission("course.edit"), asyncHandler(decideCourseRequestController));
