import { Router } from "express";
import { authMiddleware } from "../../middleware/authenticate.ts";
import { requirePermission } from "../../middleware/require-permission.ts";
import { asyncHandler } from "../../utils/async-handler.ts";
import { createDailyReviewSelectionController, getDailyReviewSelectionController, getPausedReviewsController, getReviewQueueController, getUpcomingReviewScheduleController, rescheduleReviewController, setReviewPausedController, updateReviewTimeZoneController } from "./review-scheduler.controller.ts";

const reviewSchedulerRouter = Router();

reviewSchedulerRouter.get(
  "/daily-selection",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(getDailyReviewSelectionController),
);

reviewSchedulerRouter.post(
  "/daily-selection",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(createDailyReviewSelectionController),
);

reviewSchedulerRouter.get(
  "/queue",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(getReviewQueueController),
);

reviewSchedulerRouter.get(
  "/schedule",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(getUpcomingReviewScheduleController),
);

reviewSchedulerRouter.patch(
  "/time-zone",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(updateReviewTimeZoneController),
);

reviewSchedulerRouter.get(
  "/paused",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(getPausedReviewsController),
);

reviewSchedulerRouter.patch(
  "/words/:wordId/pause",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(setReviewPausedController),
);

reviewSchedulerRouter.patch(
  "/words/:wordId/reschedule",
  authMiddleware,
  requirePermission("vocabulary.view"),
  asyncHandler(rescheduleReviewController),
);

export default reviewSchedulerRouter;
