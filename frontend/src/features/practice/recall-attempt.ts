import type { RecallConfidence, RecallPayload } from "./types";

type UuidCrypto = Pick<Crypto, "getRandomValues"> & Partial<Pick<Crypto, "randomUUID">>;

export function createSecureUuidV4(cryptoSource: UuidCrypto = globalThis.crypto): string {
  if (typeof cryptoSource.randomUUID === "function") {
    return cryptoSource.randomUUID();
  }

  // randomUUID is unavailable in insecure LAN origins. getRandomValues remains
  // available there, so use it to build a standards-compliant UUID v4.
  const bytes = cryptoSource.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// A failed save retains both its key and its immutable payload.
export function createRecallAttempt(
  wordId: string,
  correct: boolean,
  answer: string,
  confidence?: RecallConfidence,
  newId: () => string = createSecureUuidV4,
): RecallPayload {
  return Object.freeze({
    wordId,
    idempotencyKey: newId(),
    activityType: "RECALL",
    payloadVersion: 1,
    result: Object.freeze({
      correct,
      ...(answer.trim() ? { response: answer } : {}),
      ...(confidence ? { confidence } : {}),
    }),
  });
}
export class RecallAttempt {
  private payload: RecallPayload | null = null;
  private busy = false;
  private complete = false;
  get pending() {
    return this.payload;
  }
  get saved() {
    return this.complete;
  }
  async submit(
    payload: () => RecallPayload,
    send: (value: RecallPayload) => Promise<unknown>,
  ) {
    if (this.busy || this.complete) return false;
    this.busy = true;
    try {
      this.payload ??= payload();
      await send(this.payload);
      this.complete = true;
      return true;
    } finally {
      this.busy = false;
    }
  }
}
