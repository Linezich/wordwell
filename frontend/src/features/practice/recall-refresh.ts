import type { UpcomingSchedule, UpcomingScheduleItem } from "../review-scheduler/types";

export type RecallRefreshers = {
  history: () => void;
  queue: () => Promise<unknown>;
  dailyExtras: () => Promise<unknown>;
  schedule: () => Promise<UpcomingSchedule | null>;
};

/** Refresh practice-derived views after the event has already been saved. */
export async function refreshRecallData(
  wordId: string,
  refreshers: RecallRefreshers,
): Promise<UpcomingScheduleItem | null> {
  refreshers.history();
  const [, , scheduleResult] = await Promise.allSettled([
    refreshers.queue(),
    refreshers.dailyExtras(),
    refreshers.schedule(),
  ]);
  if (scheduleResult.status === "rejected" || !scheduleResult.value)
    throw new Error("Schedule refresh failed");
  return scheduleResult.value.items.find((item) => item.word.id === wordId) ?? null;
}
