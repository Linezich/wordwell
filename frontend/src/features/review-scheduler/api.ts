import { apiRequest } from "../../shared/api/http";
import type { ReviewQueue, UpcomingSchedule } from "./types";

export type DailySelection = {
  selection: null | {
    date: string;
    timeZone: string;
    policyVersion: number;
    createdAt: string;
    items: Array<{ word: { id: string; text: string; languageId: string | null; level: string | null }; phase: string }>;
  };
};

export function createDailySelection(signal?: AbortSignal) {
  return apiRequest<DailySelection>("/api/review-scheduler/daily-selection", {
    method: "POST",
    body: JSON.stringify({ limit: 25 }),
    signal,
  });
}

export type ReviewQueueQuery = {
  limit?: number;
  newOffset?: number;
  scheduledOffset?: number;
  recoveryOffset?: number;
};

export function getReviewQueue(query: ReviewQueueQuery = {}, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.newOffset !== undefined) params.set("newOffset", String(query.newOffset));
  if (query.scheduledOffset !== undefined) params.set("scheduledOffset", String(query.scheduledOffset));
  if (query.recoveryOffset !== undefined) params.set("recoveryOffset", String(query.recoveryOffset));
  const suffix = params.size ? "?" + params.toString() : "";
  return apiRequest<ReviewQueue>("/api/review-scheduler/queue" + suffix, { signal, cache: "no-store" });
}

export function getUpcomingSchedule(
  query: { limit?: number; offset?: number } = {},
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.offset !== undefined) params.set("offset", String(query.offset));
  const queryString = params.toString();
  const suffix = queryString ? `?${queryString}` : "";
  return apiRequest<UpcomingSchedule>(`/api/review-scheduler/schedule${suffix}`, { signal, cache: "no-store" });
}

export function setReviewTimeZone(timeZone: string, signal?: AbortSignal) {
  return apiRequest<{ timeZone: string }>("/api/review-scheduler/time-zone", {
    method: "PATCH",
    body: JSON.stringify({ timeZone }),
    signal,
  });
}

export type PausedReviewItem = {
  word: { id: string; text: string; languageId: string | null; level: string | null };
  phase: string;
  intervalDays: number | null;
  nextReviewDate: string | null;
  nextRetryAt: string | null;
  pausedAt: string | null;
};
export type PausedReviews = { items: PausedReviewItem[]; hasMore: boolean; nextOffset: number | null };
export const getPausedReviews = (signal?: AbortSignal) => apiRequest<PausedReviews>("/api/review-scheduler/paused?limit=100", { signal, cache: "no-store" });
export const setReviewPaused = (wordId: string, paused: boolean) => apiRequest<{ wordId: string; paused: boolean }>(`/api/review-scheduler/words/${encodeURIComponent(wordId)}/pause`, { method: "PATCH", body: JSON.stringify({ paused }) });
export const rescheduleReview = (wordId: string, date: string) => apiRequest(`/api/review-scheduler/words/${encodeURIComponent(wordId)}/reschedule`, { method: "PATCH", body: JSON.stringify({ date }) });

export const getDailySelection = (signal?: AbortSignal) =>
  apiRequest<DailySelection>("/api/review-scheduler/daily-selection", { signal, cache: "no-store" });
