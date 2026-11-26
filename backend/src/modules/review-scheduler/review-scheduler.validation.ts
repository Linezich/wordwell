import { z } from "zod";
import { Temporal } from "@js-temporal/polyfill";

export const reviewQueueQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  newOffset: z.coerce.number().int().min(0).max(100_000).default(0),
  scheduledOffset: z.coerce.number().int().min(0).max(100_000).default(0),
  recoveryOffset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const upcomingScheduleQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(5_000).default(0),
});

export const dailySelectionInputSchema = z.object({
  limit: z.coerce.number().int().min(1).max(25).default(25),
});

export const updateReviewTimeZoneSchema = z.object({
  timeZone: z.string().trim().min(1).max(64).refine((timeZone) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone });
      return true;
    } catch {
      return false;
    }
  }, "Invalid time zone"),
});

export const reviewControlParamsSchema = z.object({
  wordId: z.string().uuid(),
});

export const pauseReviewSchema = z.object({
  paused: z.boolean(),
});

export const rescheduleReviewSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date in YYYY-MM-DD format")
    .refine((value) => {
      try {
        return Temporal.PlainDate.from(value).toString() === value;
      } catch {
        return false;
      }
    }, "Invalid calendar date"),
});

export const pausedReviewsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export type ReviewQueueQuery = z.infer<typeof reviewQueueQuerySchema>;
export type UpcomingScheduleQuery = z.infer<typeof upcomingScheduleQuerySchema>;
export type DailySelectionInput = z.infer<typeof dailySelectionInputSchema>;
export type UpdateReviewTimeZoneInput = z.infer<typeof updateReviewTimeZoneSchema>;
export type ReviewControlParams = z.infer<typeof reviewControlParamsSchema>;
export type PauseReviewInput = z.infer<typeof pauseReviewSchema>;
export type RescheduleReviewInput = z.infer<typeof rescheduleReviewSchema>;
export type PausedReviewsQuery = z.infer<typeof pausedReviewsQuerySchema>;
