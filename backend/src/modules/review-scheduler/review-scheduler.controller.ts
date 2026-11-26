import type { Response } from "express";
import { AppError } from "../../errors/app-error.ts";
import type { AuthRequest } from "../../middleware/authenticate.ts";
import { createDailyReviewSelection, getDailyReviewSelection, getPausedReviews, getReviewQueue, getUpcomingReviewSchedule, rescheduleReview, setReviewPaused, updateReviewTimeZone } from "./review-scheduler.service.ts";
import { dailySelectionInputSchema, pauseReviewSchema, pausedReviewsQuerySchema, rescheduleReviewSchema, reviewControlParamsSchema, reviewQueueQuerySchema, upcomingScheduleQuerySchema, updateReviewTimeZoneSchema } from "./review-scheduler.validation.ts";

export async function getReviewQueueController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");

  const parsed = reviewQueueQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }

  res.status(200).json(await getReviewQueue(req.user.id, parsed.data));
}

export async function getDailyReviewSelectionController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  res.status(200).json(await getDailyReviewSelection(req.user.id));
}

export async function createDailyReviewSelectionController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsed = dailySelectionInputSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(200).json(await createDailyReviewSelection(req.user.id, parsed.data));
}

export async function getUpcomingReviewScheduleController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");

  const parsed = upcomingScheduleQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }

  res.status(200).json(await getUpcomingReviewSchedule(req.user.id, parsed.data));
}

export async function updateReviewTimeZoneController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");

  const parsed = updateReviewTimeZoneSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }

  res.status(200).json(await updateReviewTimeZone(req.user.id, parsed.data));
}

export async function getPausedReviewsController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsed = pausedReviewsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(200).json(await getPausedReviews(req.user.id, parsed.data));
}

export async function setReviewPausedController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const params = reviewControlParamsSchema.safeParse(req.params);
  const body = pauseReviewSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: [...(params.success ? [] : params.error.issues), ...(body.success ? [] : body.error.issues)] });
    return;
  }
  res.status(200).json(await setReviewPaused(req.user.id, params.data, body.data));
}

export async function rescheduleReviewController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const params = reviewControlParamsSchema.safeParse(req.params);
  const body = rescheduleReviewSchema.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ message: "Validation failed", errors: [...(params.success ? [] : params.error.issues), ...(body.success ? [] : body.error.issues)] });
    return;
  }
  res.status(200).json(await rescheduleReview(req.user.id, params.data, body.data));
}
