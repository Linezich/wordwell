
import { Temporal } from "@js-temporal/polyfill";
import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";
import { applyRecallPracticeEventOnce } from "../review-scheduler/review-scheduler.service.ts";
import { getWordById } from "../vocabulary/vocabulary.service.ts";
import type {
  CreatePracticeEventInput,
  PracticeEventHistoryQuery,
} from "./practice-events.validation.ts";

// Only the authored-question grading service supplies this server-generated metadata.
// The public practice-event schema stays strict and rejects authoredQuestion fields.
type VerifiedRecognitionInput = Omit<Extract<CreatePracticeEventInput, { activityType: "RECOGNITION" }>, "result"> & {
  result: {
    correct: boolean;
    authoredQuestion: { revisionId: string; questionId: string; optionId: string };
  };
};

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(
      value as Record<string, unknown>,
    ).sort(([a], [b]) => a.localeCompare(b));

    return `{${entries
      .map(
        ([key, nested]) =>
          `${JSON.stringify(key)}:${canonicalJson(nested)}`,
      )
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

export async function createPracticeEvent(
  userId: string,
  input: CreatePracticeEventInput | VerifiedRecognitionInput,
) {
  // Check that the user can access the word.
  const word = await getWordById(input.wordId, userId);
  if (word.status === "ARCHIVED") throw new AppError(404, "Word is no longer available");

  return db.transaction(async (tx) => {
    // Make retries safe by using the idempotency key.
    const event = await tx.orm.public.PracticeEvent.upsert({
      create: {
        userId,
        wordId: input.wordId,
        idempotencyKey: input.idempotencyKey,
        activityType: input.activityType,
        payloadVersion: input.payloadVersion,
        result: input.result,
      },
      update: {},
      conflictOn: {
        userId,
        idempotencyKey: input.idempotencyKey,
      },
    });

    const sameRequest =
      event.wordId === input.wordId &&
      event.activityType === input.activityType &&
      event.payloadVersion === input.payloadVersion &&
      canonicalJson(event.result) === canonicalJson(input.result);

    if (!sameRequest) {
      throw new AppError(
        409,
        "Idempotency key was already used for a different practice event",
      );
    }

    // Apply the scheduling effect only once.
    await applyRecallPracticeEventOnce(tx, event);

    return event;
  });
}

function encodeCursor(event: {
  id: string;
  createdAt: Temporal.Instant;
}): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: event.createdAt.toString(),
      id: event.id,
    }),
    "utf8",
  ).toString("base64url");
}

export async function getPracticeEventHistory(
  userId: string,
  query: PracticeEventHistoryQuery,
) {
  if (!userId) {
    throw new AppError(401, "Authentication required");
  }

  // Check access to the requested word, if a filter was supplied.
  if (query.wordId) {
    await getWordById(query.wordId, userId);
  }

  // Build a query scoped to the authenticated user.
  const orderedEvents = db.orm.public.PracticeEvent
    .where(
      query.wordId
        ? { userId, wordId: query.wordId }
        : { userId },
    )
    .orderBy([
      (event) => event.createdAt.desc(),
      (event) => event.id.desc(),
    ]);

  // Fetch one extra event to determine whether another page exists.
  const page = query.cursor
    ? await orderedEvents
        .cursor({
          createdAt: Temporal.Instant.from(
            query.cursor.createdAt,
          ),
          id: query.cursor.id,
        })
        .limit(query.limit + 1)
        .all()
    : await orderedEvents
        .limit(query.limit + 1)
        .all();

  const hasMore = page.length > query.limit;
  const events = page.slice(0, query.limit);
  const lastEvent = events.at(-1);

  return {
    events,
    nextCursor:
      hasMore && lastEvent
        ? encodeCursor(lastEvent)
        : null,
  };
}

// Retrieve one event, but only if it belongs to this user.
export async function getPracticeEventById(
  userId: string,
  eventId: string,
) {
  if (!userId) {
    throw new AppError(401, "Authentication required");
  }

  const events = await db.orm.public.PracticeEvent
    .where({
      id: eventId,
      userId,
    })
    .limit(1)
    .all();

  const event = events[0];

  if (!event) {
    throw new AppError(404, "Practice event not found");
  }

  return event;
}
