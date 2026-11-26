import { apiRequest } from "../../shared/api/http";
import type { PracticeHistory, RecallPayload, RecognitionPayload } from "./types";
export function getHistory(
  wordId: string,
  cursor?: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ wordId, limit: "10" });
  if (cursor) query.set("cursor", cursor);
  return apiRequest<PracticeHistory>(`/api/practice-events?${query}`, {
    signal,
  });
}
export const recordRecall = (payload: RecallPayload) =>
  apiRequest("/api/practice-events", {
    method: "POST",
    body: JSON.stringify(payload),
  });
export const recordRecognition = (payload: RecognitionPayload) =>
  apiRequest("/api/practice-events", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export type AdditionalPracticePayload = {
  wordId: string;
  idempotencyKey: string;
  activityType: "TRANSLATION" | "LISTENING" | "PRONUNCIATION";
  payloadVersion: 1;
  result: { correct?: boolean; response?: string; selfAssessment?: "NEEDS_PRACTICE" | "OK" | "GOOD" };
};
export const recordAdditionalPractice = (payload: AdditionalPracticePayload) => apiRequest("/api/practice-events", {
  method: "POST",
  body: JSON.stringify(payload),
});
export const getPracticeEvent = (eventId: string, signal?: AbortSignal) => apiRequest<import("./types").PracticeEvent>(`/api/practice-events/${encodeURIComponent(eventId)}`, { signal });
