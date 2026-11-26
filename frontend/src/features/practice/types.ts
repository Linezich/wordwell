export type PracticeEvent = {
  id: string;
  activityType: string;
  payloadVersion?: number;
  result: Record<string, unknown> | null;
  createdAt: string;
};
export type PracticeHistory = {
  events: PracticeEvent[];
  nextCursor: string | null;
};
export type RecallConfidence = "LOW" | "MEDIUM" | "HIGH";
export type RecallPayload = {
  wordId: string;
  idempotencyKey: string;
  activityType: "RECALL";
  payloadVersion: 1;
  result: {
    correct: boolean;
    response?: string;
    confidence?: RecallConfidence;
  };
};
export type RecognitionPayload = {
  wordId: string;
  idempotencyKey: string;
  activityType: "RECOGNITION";
  payloadVersion: 1;
  result: { correct: boolean };
};
