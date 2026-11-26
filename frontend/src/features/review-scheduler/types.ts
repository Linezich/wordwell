import type { Word } from "../vocabulary/types";

export type ReviewQueueItem = {
  word: {
    id: string;
    text: string;
    languageId: string | null;
    level: string | null;
  };
  phase: string;
  intervalDays: number | null;
  nextReviewDate: string | null;
  nextRetryAt: string | null;
  appointmentTiming?: "TODAY" | "OVERDUE";
};

export type ReviewQueuePage = {
  items: ReviewQueueItem[];
  hasMore: boolean;
  nextOffset: number | null;
};

export type ReviewQueue = {
  date: string;
  timeZone: string;
  totals: {
    newWords: number;
    scheduled: number;
    recovery: number;
    all: number;
  };
  newWords: ReviewQueuePage;
  scheduled: ReviewQueuePage;
  recovery: ReviewQueuePage;
};

export type ReviewQueueGroup = "newWords" | "scheduled" | "recovery";

export type UpcomingScheduleItem = {
  word: {
    id: string;
    text: string;
    languageId: string | null;
    level: string | null;
  };
  phase: string;
  intervalDays: number | null;
  appointmentType: "DAY" | "RETRY";
  nextReviewDate: string | null;
  nextRetryAt: string | null;
  daysUntil: number;
  timeZone: string;
};

export type UpcomingSchedule = {
  date: string;
  timeZone: string;
  items: UpcomingScheduleItem[];
  hasMore: boolean;
  nextOffset: number | null;
};

export function queueWordToWord(item: ReviewQueueItem): Word {
  return {
    id: item.word.id,
    text: item.word.text,
    languageId: item.word.languageId ?? undefined,
    level: item.word.level,
    status: "PUBLISHED",
  };
}
