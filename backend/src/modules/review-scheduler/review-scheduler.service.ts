import { visibleVocabularyWords } from "../vocabulary/vocabulary.visibility.ts";
import { createHash } from "node:crypto";
import { randomUUID } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { and, or } from "@prisma/orm-postgres/orm-client";
import { AppError } from "../../errors/app-error.ts";
import { userHasPermission } from "../../middleware/require-permission.ts";
import { db } from "../../prisma/db.ts";
import type { RecallConfidence } from "./review-scheduler.math.ts";
import {
  transitionRecallReview,
  type ReviewPhase,
  type ReviewState,
} from "./review-scheduler.transitions.ts";
import type { DailySelectionInput, PauseReviewInput, PausedReviewsQuery, ReviewControlParams, ReviewQueueQuery, RescheduleReviewInput, UpcomingScheduleQuery, UpdateReviewTimeZoneInput } from "./review-scheduler.validation.ts";

type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

type RecallPracticeEvent = {
  id: string;
  userId: string;
  wordId: string;
  activityType: string;
  result: unknown;
  createdAt: Temporal.Instant;
};

function parseRecallResult(value: unknown): { correct: boolean; confidence?: RecallConfidence } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError(500, "Stored recall event has an invalid result");
  }

  const result = value as Record<string, unknown>;
  if (typeof result.correct !== "boolean") {
    throw new AppError(500, "Stored recall event has an invalid result");
  }
  if (result.confidence !== undefined && !["LOW", "MEDIUM", "HIGH"].includes(result.confidence as string)) {
    throw new AppError(500, "Stored recall event has an invalid confidence value");
  }

  return {
    correct: result.correct,
    ...(result.confidence === undefined ? {} : { confidence: result.confidence as RecallConfidence }),
  };
}

function parseReviewState(row: {
  phase: string;
  nextReviewDate: Temporal.PlainDate | null;
  nextRetryAt: Temporal.Instant | null;
  intervalDays: number | null;
  qualifyingResults: unknown;
}): ReviewState {
  if (!Array.isArray(row.qualifyingResults) || !row.qualifyingResults.every((item) => typeof item === "boolean")) {
    throw new AppError(500, "Stored review state has invalid qualifying results");
  }

  return {
    phase: row.phase as ReviewPhase,
    // Prisma's Postgres runtime uses temporal-polyfill/global while the pure
    // scheduler uses @js-temporal/polyfill. Normalize at this boundary so the
    // transition function receives instances from its own Temporal runtime.
    nextReviewDate: row.nextReviewDate === null
      ? null
      : Temporal.PlainDate.from(row.nextReviewDate.toString()),
    nextRetryAt: row.nextRetryAt === null
      ? null
      : Temporal.Instant.from(row.nextRetryAt.toString()),
    intervalDays: row.intervalDays,
    qualifyingResults: row.qualifyingResults,
  };
}

/**
 * Applies a newly persisted RECALL event exactly once. The caller must run this
 * inside the same transaction that creates/upserts the PracticeEvent.
 */
export async function applyRecallPracticeEventOnce(
  tx: TransactionClient,
  event: RecallPracticeEvent,
): Promise<void> {
  if (event.activityType !== "RECALL") return;
  const recallResult = parseRecallResult(event.result);
  const claimId = randomUUID();
  const application = await tx.orm.public.PracticeEventReviewApplication.upsert({
    create: { id: claimId, practiceEventId: event.id },
    update: {},
    conflictOn: { practiceEventId: event.id },
  });

  // The unique event key elects one transaction as the sole state updater.
  if (application.id !== claimId) return;

  const user = await tx.orm.public.User.where({ id: event.userId }).select("timeZone").first();
  if (!user) throw new AppError(404, "User not found");

  // The state upsert also serializes different events for the same user/word:
  // Postgres locks the unique row, then returns the latest committed values.
  const current = await tx.orm.public.UserWordReviewState.upsert({
    create: {
      userId: event.userId,
      wordId: event.wordId,
      phase: "NEW",
      nextReviewDate: null,
      nextRetryAt: null,
      intervalDays: null,
      qualifyingResults: [],
    },
    update: { updatedAt: Temporal.Now.instant() },
    conflictOn: { userId: event.userId, wordId: event.wordId },
  });

  let transition: ReturnType<typeof transitionRecallReview>;
  try {
    transition = transitionRecallReview(
      parseReviewState(current),
      recallResult,
      Temporal.Instant.from(event.createdAt.toString()),
      user.timeZone,
    );
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) {
      throw new AppError(500, "Stored review state or user timezone is invalid");
    }
    throw error;
  }

  await tx.orm.public.UserWordReviewState.where({ id: current.id }).update({
    phase: transition.phase,
    nextReviewDate: transition.nextReviewDate,
    nextRetryAt: transition.nextRetryAt,
    intervalDays: transition.intervalDays,
    qualifyingResults: transition.qualifyingResults,
    updatedAt: Temporal.Now.instant(),
  });
}

const DAY_SCALE_PHASES = ["STEP_1", "STEP_3", "STEP_7", "ADAPTIVE"] as const;

export async function updateReviewTimeZone(userId: string, input: UpdateReviewTimeZoneInput) {
  const user = await db.orm.public.User.where({ id: userId }).first();
  if (!user) throw new AppError(404, "User not found");
  await db.orm.public.User.where({ id: userId }).update({ timeZone: input.timeZone });
  return { timeZone: input.timeZone };
}

function localStartOfDay(date: Temporal.PlainDate, timeZone: string): Temporal.Instant {
  return Temporal.ZonedDateTime.from({
    timeZone,
    year: date.year,
    month: date.month,
    day: date.day,
    hour: 0,
    minute: 0,
    second: 0,
  }).toInstant();
}

/**
 * Return the actionable review queue for the current user's saved, visible
 * words. Overdue reviews are exposed separately for recovery selection; they
 * are never folded into today's scheduled set.
 */
export async function getReviewQueue(userId: string, query: ReviewQueueQuery) {
  const user = await db.orm.public.User.where({ id: userId }).select("timeZone").first();
  if (!user) throw new AppError(404, "User not found");

  let today: Temporal.PlainDate;
  let startOfToday: Temporal.Instant;
  let startOfTomorrow: Temporal.Instant;
  const now = Temporal.Now.instant();
  try {
    today = now.toZonedDateTimeISO(user.timeZone).toPlainDate();
    startOfToday = localStartOfDay(today, user.timeZone);
    startOfTomorrow = localStartOfDay(today.add({ days: 1 }), user.timeZone);
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) {
      throw new AppError(500, "Stored review timezone is invalid");
    }
    throw error;
  }

  const includeDrafts = await userHasPermission(userId, "vocabulary.publish");
  const visibleWords = visibleVocabularyWords(includeDrafts, userId)
    .where((word) => word.savedByUsers.some((saved) => and(
      saved.userId.eq(userId), saved.removedAt.isNull(),
      or(saved.wantsToLearn.eq(true), saved.wantsToLearn.isNull()),
      or(saved.selfReportedKnown.eq(false), saved.selfReportedKnown.isNull()),
    )));

  // Ownership, visibility, due classification, and page bounds are all applied
  // in SQL. Inventory removal therefore hides a word without deleting state.
  const withUserReview = visibleWords
    .where((word) => word.reviewStates.some((state) => and(state.userId.eq(userId), state.pausedAt.isNull())));
  const includeUserReview = (words: typeof withUserReview) =>
    words.include("reviewStates", (states) => states.where({ userId }));

  const newWords = visibleWords
    .where((word) => word.reviewStates.none((state) => state.userId.eq(userId)));
  const scheduledWords = withUserReview.where((word) => word.reviewStates.some((state) => and(
    state.userId.eq(userId),
    or(
      and(state.phase.in(DAY_SCALE_PHASES), state.nextReviewDate.eq(today)),
      and(
        state.phase.eq("RETRY"),
        state.nextRetryAt.gte(startOfToday),
        state.nextRetryAt.lt(startOfTomorrow),
        state.nextRetryAt.lte(now),
      ),
    ),
  )));
  const recoveryWords = withUserReview.where((word) => word.reviewStates.some((state) => and(
    state.userId.eq(userId),
    or(
      and(state.phase.in(DAY_SCALE_PHASES), state.nextReviewDate.lt(today)),
      and(state.phase.eq("RETRY"), state.nextRetryAt.lt(startOfToday)),
    ),
  )));

  const [newTotal, scheduledTotal, recoveryTotal, newRows, scheduledRows, recoveryRows] = await Promise.all([
    newWords.aggregate((aggregate) => ({ total: aggregate.count() })),
    scheduledWords.aggregate((aggregate) => ({ total: aggregate.count() })),
    recoveryWords.aggregate((aggregate) => ({ total: aggregate.count() })),
    newWords
      .select("id", "text", "languageId", "level")
      .orderBy([(word) => word.text.asc(), (word) => word.id.asc()])
      .limit(query.limit + 1)
      .offset(query.newOffset)
      .all(),
    includeUserReview(scheduledWords)
      .orderBy([(word) => word.text.asc(), (word) => word.id.asc()])
      .limit(query.limit + 1)
      .offset(query.scheduledOffset)
      .all(),
    includeUserReview(recoveryWords)
      .orderBy([(word) => word.text.asc(), (word) => word.id.asc()])
      .limit(query.limit + 1)
      .offset(query.recoveryOffset)
      .all(),
  ]);

  const itemFor = (
    word: (typeof scheduledRows)[number] | (typeof recoveryRows)[number],
    appointmentTiming: "TODAY" | "OVERDUE",
  ) => {
    const state = word.reviewStates[0];
    if (!state) throw new AppError(500, "Review state was not loaded");
    return {
      word: { id: word.id, text: word.text, languageId: word.languageId, level: word.level },
      phase: state.phase,
      intervalDays: state.intervalDays,
      nextReviewDate: state.nextReviewDate,
      nextRetryAt: state.nextRetryAt,
      appointmentTiming,
    };
  };

  const newHasMore = newRows.length > query.limit;
  const scheduledHasMore = scheduledRows.length > query.limit;
  const recoveryHasMore = recoveryRows.length > query.limit;

  return {
    date: today.toString(),
    timeZone: user.timeZone,
    totals: {
      newWords: newTotal.total,
      scheduled: scheduledTotal.total,
      recovery: recoveryTotal.total,
      all: newTotal.total + scheduledTotal.total + recoveryTotal.total,
    },
    newWords: {
      items: newRows.slice(0, query.limit).map((word) => ({
        word,
        phase: "NEW" as const,
        intervalDays: null,
        nextReviewDate: null,
        nextRetryAt: null,
      })),
      hasMore: newHasMore,
      nextOffset: newHasMore ? query.newOffset + query.limit : null,
    },
    scheduled: {
      items: scheduledRows.slice(0, query.limit).map((row) => itemFor(row, "TODAY")),
      hasMore: scheduledHasMore,
      nextOffset: scheduledHasMore ? query.scheduledOffset + query.limit : null,
    },
    recovery: {
      items: recoveryRows.slice(0, query.limit).map((row) => itemFor(row, "OVERDUE")),
      hasMore: recoveryHasMore,
      nextOffset: recoveryHasMore ? query.recoveryOffset + query.limit : null,
    },
  };
}

function parseDailySelectionIds(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((id) => typeof id === "string")) {
    throw new AppError(500, "Stored daily review selection is invalid");
  }
  return value;
}

async function renderDailyReviewSelection(
  userId: string,
  row: {
    localDate: Temporal.PlainDate;
    policyVersion: number;
    timeZone: string;
    createdAt: Temporal.Instant;
    selectedWordIds: unknown;
  },
) {
  const ids = parseDailySelectionIds(row.selectedWordIds);
  const includeDrafts = await userHasPermission(userId, "vocabulary.publish");
  const words = ids.length ? await visibleVocabularyWords(includeDrafts, userId)
    .where((word) => and(
      word.id.in(ids),
      word.savedByUsers.some((saved) => and(
        saved.userId.eq(userId), saved.removedAt.isNull(),
        or(saved.wantsToLearn.eq(true), saved.wantsToLearn.isNull()),
        or(saved.selfReportedKnown.eq(false), saved.selfReportedKnown.isNull()),
      )),
    ))
    .select("id", "text", "languageId", "level")
    .all() : [];
  const wordsById = new Map(words.map((word) => [word.id, word]));
  const dayStart = localStartOfDay(row.localDate, row.timeZone);
  const nextDayStart = localStartOfDay(row.localDate.add({ days: 1 }), row.timeZone);
  const [states, events] = await Promise.all([
    ids.length ? db.orm.public.UserWordReviewState.where({ userId })
      .where((state) => state.wordId.in(ids)).all() : [],
    ids.length ? db.orm.public.PracticeEvent.where({ userId })
      .where((event) => and(event.createdAt.gte(dayStart), event.createdAt.lt(nextDayStart)))
      .select("wordId").all() : [],
  ]);
  const stateByWord = new Map(states.map((state) => [state.wordId, state]));
  const practicedToday = new Set(events.map((event) => event.wordId));
  return {
    selection: {
      date: row.localDate.toString(),
      timeZone: row.timeZone,
      policyVersion: row.policyVersion,
      createdAt: row.createdAt.toString(),
      items: ids.flatMap((id) => {
        const word = wordsById.get(id);
        if (!word || practicedToday.has(id)) return [];
        const state = stateByWord.get(id);
        if (!state) return [{ word, phase: "NEW" as const }];
        if (state.pausedAt !== null) return [];
        const dueToday = (state.nextReviewDate !== null
          && Temporal.PlainDate.from(state.nextReviewDate.toString()).equals(row.localDate))
          || (state.nextRetryAt !== null && Temporal.Instant.compare(
            Temporal.Instant.from(state.nextRetryAt.toString()), nextDayStart,
          ) < 0 && Temporal.Instant.compare(Temporal.Instant.from(state.nextRetryAt.toString()), dayStart) >= 0);
        const overdue = (state.nextReviewDate !== null
          && Temporal.PlainDate.compare(Temporal.PlainDate.from(state.nextReviewDate.toString()), row.localDate) < 0)
          || (state.nextRetryAt !== null
            && Temporal.Instant.compare(Temporal.Instant.from(state.nextRetryAt.toString()), dayStart) < 0);
        const futureAdaptive = state.phase === "ADAPTIVE" && state.nextReviewDate !== null
          && Temporal.PlainDate.compare(Temporal.PlainDate.from(state.nextReviewDate.toString()), row.localDate) > 0;
        if (dueToday || (!overdue && !futureAdaptive)) return [];
        return [{ word, phase: state.phase }];
      }),
    },
  };
}

async function getDailySelectionContext(userId: string) {
  const user = await db.orm.public.User.where({ id: userId }).select("timeZone").first();
  if (!user) throw new AppError(404, "User not found");
  let date: Temporal.PlainDate;
  try {
    date = Temporal.Now.instant().toZonedDateTimeISO(user.timeZone).toPlainDate();
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) throw new AppError(500, "Stored review timezone is invalid");
    throw error;
  }
  const dayKey = Temporal.Now.instant().toZonedDateTimeISO("UTC").toPlainDate().toString();
  return { timeZone: user.timeZone, date, dayKey };
}

export async function getDailyReviewSelection(userId: string) {
  const { dayKey, date } = await getDailySelectionContext(userId);
  const row = await db.orm.public.UserDailyReviewSelection.where({ userId, dayKey }).first()
    ?? await db.orm.public.UserDailyReviewSelection.where({ userId, localDate: date }).first();
  if (!row) return { selection: null };
  return renderDailyReviewSelection(userId, row);
}

export async function createDailyReviewSelection(userId: string, input: DailySelectionInput) {
  const { date, timeZone, dayKey } = await getDailySelectionContext(userId);
  const existing = await db.orm.public.UserDailyReviewSelection.where({ userId, dayKey }).first()
    ?? await db.orm.public.UserDailyReviewSelection.where({ userId, localDate: date }).first();
  if (existing) return renderDailyReviewSelection(userId, existing);

  const includeDrafts = await userHasPermission(userId, "vocabulary.publish");
  const now = Temporal.Now.instant();
  const startOfDay = localStartOfDay(date, timeZone);
  const startOfTomorrow = localStartOfDay(date.add({ days: 1 }), timeZone);
  const inventory = await db.orm.public.UserWord.where({ userId, removedAt: null }).all();
  const inventoryIds = inventory.map((item) => item.wordId);
  const visibleWords = inventoryIds.length ? await visibleVocabularyWords(includeDrafts, userId)
    .where((word) => word.id.in(inventoryIds))
    .select("id", "text", "languageId", "level")
    .all() : [];
  const visibleIds = new Set(visibleWords.map((word) => word.id));
  const [states, events] = await Promise.all([
    db.orm.public.UserWordReviewState.where({ userId }).all(),
    db.orm.public.PracticeEvent.where({ userId })
      .where((event) => and(event.createdAt.gte(startOfDay), event.createdAt.lt(startOfTomorrow)))
      .select("wordId")
      .all(),
  ]);
  const stateByWord = new Map(states.map((state) => [state.wordId, state]));
  const practicedToday = new Set(events.map((event) => event.wordId));
  const dayPhases = new Set(["STEP_1", "STEP_3", "STEP_7", "ADAPTIVE"]);
  const candidates = inventory.flatMap((saved) => {
    const wordId = saved.wordId;
    if (saved.wantsToLearn === false || saved.selfReportedKnown === true || !visibleIds.has(wordId) || practicedToday.has(wordId)) return [];
    const state = stateByWord.get(wordId);
    if (!state) return [{ wordId, importance: saved.importance, usefulness: saved.usefulness }];
    if (state.pausedAt !== null) return [];
    const overdueDayScale = dayPhases.has(state.phase) && state.nextReviewDate !== null
      && Temporal.PlainDate.from(state.nextReviewDate.toString()).since(date).days < 0;
    const overdueRetry = state.phase === "RETRY" && state.nextRetryAt !== null
      && Temporal.Instant.compare(Temporal.Instant.from(state.nextRetryAt.toString()), startOfDay) < 0;
    const futureAdaptive = state.phase === "ADAPTIVE" && state.nextReviewDate !== null
      && Temporal.PlainDate.from(state.nextReviewDate.toString()).since(date).days > 0;
    if (!overdueDayScale && !overdueRetry && !futureAdaptive) return [];
    return [{ wordId, importance: saved.importance, usefulness: saved.usefulness }];
  });
  // Policy v2 uses deterministic exponential-race weighted sampling without
  // replacement. For each candidate, U=(first SHA-256 uint32 + 1)/2^32+1,
  // W=3+(importance ?? 0)+(usefulness ?? 0), and score=-ln(U)/W; the lowest
  // scores win. Untouched words and words marked Learning are candidates. The
  // baseline 3 preserves the default untouched/learning intention weight. Hash input includes user, UTC day,
  // policy version, and word ID, so POST retries cannot reshuffle a batch.
  const selected = candidates.map((candidate) => {
    const digest = createHash("sha256").update(`${userId}:${dayKey}:daily-extras-v2:${candidate.wordId}`).digest();
    const uniform = (digest.readUInt32BE(0) + 1) / 0x1_0000_0001;
    const weight = 3 + (candidate.importance ?? 0) + (candidate.usefulness ?? 0);
    return { id: candidate.wordId, score: -Math.log(uniform) / weight };
  }).sort((a, b) => a.score - b.score || a.id.localeCompare(b.id))
    .slice(0, Math.min(25, input.limit)).map(({ id }) => id);

  const row = await db.orm.public.UserDailyReviewSelection.upsert({
    create: {
      userId,
      dayKey,
      localDate: date,
      timeZone,
      policyVersion: 2,
      selectedWordIds: selected,
    },
    update: {},
    conflictOn: { userId, dayKey },
  });
  return renderDailyReviewSelection(userId, row);
}

/**
 * Return the next day-scale reviews and exact-time retries for the user's
 * currently saved, visible words. Day-scale appointments are calendar dates
 * in the learner's timezone; retries retain their exact timestamp.
 */
export async function getUpcomingReviewSchedule(userId: string, query: UpcomingScheduleQuery) {
  const user = await db.orm.public.User.where({ id: userId }).select("timeZone").first();
  if (!user) throw new AppError(404, "User not found");

  const now = Temporal.Now.instant();
  let today: Temporal.PlainDate;
  try {
    today = now.toZonedDateTimeISO(user.timeZone).toPlainDate();
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) {
      throw new AppError(500, "Stored review timezone is invalid");
    }
    throw error;
  }

  const includeDrafts = await userHasPermission(userId, "vocabulary.publish");
  const fetchCount = query.offset + query.limit + 1;
  const eligibleStates = db.orm.public.UserWordReviewState.where({ userId });
  const visibleEligibleStates = includeDrafts
    ? eligibleStates.where((state) => state.word.some(
      (word) => and(word.status.neq("ARCHIVED"), word.savedByUsers.some((saved) => and(
        saved.userId.eq(userId), saved.removedAt.isNull(),
        or(saved.wantsToLearn.eq(true), saved.wantsToLearn.isNull()),
        or(saved.selfReportedKnown.eq(false), saved.selfReportedKnown.isNull()),
      ))),
    ))
    : eligibleStates.where((state) => state.word.some((word) => and(
      word.status.eq("PUBLISHED"),
      word.savedByUsers.some((saved) => and(
        saved.userId.eq(userId), saved.removedAt.isNull(),
        or(saved.wantsToLearn.eq(true), saved.wantsToLearn.isNull()),
        or(saved.selfReportedKnown.eq(false), saved.selfReportedKnown.isNull()),
      )),
    )));
  const [dayRows, retryRows] = await Promise.all([
    visibleEligibleStates
      .where((state) => and(
        state.pausedAt.isNull(),
        state.phase.in(DAY_SCALE_PHASES),
        state.nextReviewDate.gt(today),
      ))
      .orderBy([(state) => state.nextReviewDate.asc(), (state) => state.wordId.asc()])
      .limit(fetchCount)
      .all(),
    visibleEligibleStates
      .where({ phase: "RETRY" })
      .where((state) => state.pausedAt.isNull())
      .where((state) => state.nextRetryAt.gt(now))
      .orderBy([(state) => state.nextRetryAt.asc(), (state) => state.wordId.asc()])
      .limit(fetchCount)
      .all(),
  ]);

  const wordIds = [...new Set([...dayRows, ...retryRows].map((state) => state.wordId))];
  const words = wordIds.length
    ? await visibleVocabularyWords(includeDrafts, userId)
      .where((word) => and(
        word.id.in(wordIds),
        word.savedByUsers.some((saved) => and(
          saved.userId.eq(userId), saved.removedAt.isNull(),
          or(saved.wantsToLearn.eq(true), saved.wantsToLearn.isNull()),
          or(saved.selfReportedKnown.eq(false), saved.selfReportedKnown.isNull()),
        )),
      ))
      .select("id", "text", "languageId", "level")
      .all()
    : [];
  const wordsById = new Map(words.map((word) => [word.id, word]));

  const items = [...dayRows, ...retryRows].flatMap((state) => {
    const word = wordsById.get(state.wordId);
    if (!word) return [];

    const retryAt = state.nextRetryAt === null
      ? null
      : Temporal.Instant.from(state.nextRetryAt.toString());
    const reviewDate = state.nextReviewDate === null
      ? null
      : Temporal.PlainDate.from(state.nextReviewDate.toString());
    const appointmentAt = retryAt ?? (reviewDate ? localStartOfDay(reviewDate, user.timeZone) : null);
    const appointmentDate = retryAt
      ? retryAt.toZonedDateTimeISO(user.timeZone).toPlainDate()
      : reviewDate;
    if (!appointmentAt || !appointmentDate) return [];

    return [{
      word,
      phase: state.phase,
      intervalDays: state.intervalDays,
      appointmentType: retryAt ? "RETRY" as const : "DAY" as const,
      nextReviewDate: reviewDate?.toString() ?? null,
      nextRetryAt: retryAt?.toString() ?? null,
      daysUntil: today.until(appointmentDate).days,
      timeZone: user.timeZone,
      sortAt: appointmentAt,
    }];
  }).sort((left, right) =>
    Temporal.Instant.compare(left.sortAt, right.sortAt) ||
    left.word.id.localeCompare(right.word.id) ||
    left.appointmentType.localeCompare(right.appointmentType),
  );

  const page = items.slice(query.offset, query.offset + query.limit);
  return {
    date: today.toString(),
    timeZone: user.timeZone,
    items: page.map(({ sortAt: _sortAt, ...item }) => item),
    hasMore: items.length > query.offset + query.limit,
    nextOffset: items.length > query.offset + query.limit
      ? query.offset + query.limit
      : null,
  };
}

async function getOwnedReviewState(userId: string, wordId: string) {
  const saved = await db.orm.public.UserWord.where({ userId, wordId, removedAt: null }).first();
  if (!saved) throw new AppError(404, "Saved word not found");
  const state = await db.orm.public.UserWordReviewState.where({ userId, wordId }).first();
  if (!state) throw new AppError(404, "Review schedule not found");
  const includeDrafts = await userHasPermission(userId, "vocabulary.publish");
  const word = await visibleVocabularyWords(includeDrafts, userId)
    .where({ id: wordId }).select("id").first();
  if (!word) throw new AppError(404, "Saved word not found");
  return state;
}

export async function setReviewPaused(userId: string, params: ReviewControlParams, input: PauseReviewInput) {
  const state = await getOwnedReviewState(userId, params.wordId);
  if (state.phase === "NEW") throw new AppError(409, "A new word has no review schedule to pause");
  const pausedAt = state.pausedAt === null ? null : Temporal.Instant.from(state.pausedAt.toString());
  if (input.paused === Boolean(pausedAt)) {
    return { wordId: params.wordId, paused: input.paused, pausedAt: pausedAt?.toString() ?? null };
  }

  if (input.paused) {
    const now = Temporal.Now.instant();
    await db.orm.public.UserWordReviewState.where({ id: state.id }).update({ pausedAt: now });
    return { wordId: params.wordId, paused: true, pausedAt: now.toString() };
  }

  const user = await db.orm.public.User.where({ id: userId }).select("timeZone").first();
  if (!user) throw new AppError(404, "User not found");
  if (!pausedAt) throw new AppError(409, "Review schedule is not paused");
  const now = Temporal.Now.instant();
  const changes = { pausedAt: null, updatedAt: now };
  if (state.phase === "RETRY" && state.nextRetryAt !== null) {
    await db.orm.public.UserWordReviewState.where({ id: state.id }).update({
      ...changes,
      nextRetryAt: Temporal.Instant.from(state.nextRetryAt.toString()).add(now.since(pausedAt)),
    });
  } else if (state.nextReviewDate !== null) {
    const pauseDate = pausedAt.toZonedDateTimeISO(user.timeZone).toPlainDate();
    const resumeDate = now.toZonedDateTimeISO(user.timeZone).toPlainDate();
    const elapsedDays = pauseDate.until(resumeDate).days;
    await db.orm.public.UserWordReviewState.where({ id: state.id }).update({
      ...changes,
      ...(elapsedDays > 0
        ? { nextReviewDate: Temporal.PlainDate.from(state.nextReviewDate.toString()).add({ days: elapsedDays }) }
        : {}),
    });
  } else {
    await db.orm.public.UserWordReviewState.where({ id: state.id }).update(changes);
  }
  return { wordId: params.wordId, paused: false, pausedAt: null };
}

export async function rescheduleReview(userId: string, params: ReviewControlParams, input: RescheduleReviewInput) {
  const state = await getOwnedReviewState(userId, params.wordId);
  if (state.phase === "NEW") throw new AppError(409, "A new word has no review schedule to reschedule");
  if (state.pausedAt !== null) throw new AppError(409, "Resume the review before rescheduling it");
  const user = await db.orm.public.User.where({ id: userId }).select("timeZone").first();
  if (!user) throw new AppError(404, "User not found");
  const date = Temporal.PlainDate.from(input.date);
  let today: Temporal.PlainDate;
  try {
    today = Temporal.Now.instant().toZonedDateTimeISO(user.timeZone).toPlainDate();
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) throw new AppError(500, "Stored review timezone is invalid");
    throw error;
  }
  if (Temporal.PlainDate.compare(date, today) <= 0) throw new AppError(400, "Choose a future local date");
  if (Temporal.PlainDate.compare(date, today.add({ days: 365 })) > 0) throw new AppError(400, "Review date cannot be more than 365 days away");

  const updated = state.phase === "RETRY"
    ? await db.orm.public.UserWordReviewState.where({ id: state.id }).update({ nextRetryAt: localStartOfDay(date, user.timeZone), updatedAt: Temporal.Now.instant() })
    : await db.orm.public.UserWordReviewState.where({ id: state.id }).update({ nextReviewDate: date, updatedAt: Temporal.Now.instant() });
  if (!updated) throw new AppError(404, "Review schedule not found");
  return {
    wordId: params.wordId,
    phase: updated.phase,
    nextReviewDate: updated.nextReviewDate?.toString() ?? null,
    nextRetryAt: updated.nextRetryAt?.toString() ?? null,
    timeZone: user.timeZone,
  };
}

export async function getPausedReviews(userId: string, query: PausedReviewsQuery) {
  const includeDrafts = await userHasPermission(userId, "vocabulary.publish");
  const states = await db.orm.public.UserWordReviewState.where({ userId })
    .where((state) => state.word.some((word) => and(
      includeDrafts ? word.status.neq("ARCHIVED") : word.status.eq("PUBLISHED"),
      word.savedByUsers.some((saved) => and(saved.userId.eq(userId), saved.removedAt.isNull())),
    )))
    .where((state) => state.pausedAt.isNotNull())
    .orderBy([(state) => state.pausedAt.desc(), (state) => state.wordId.asc()])
    .limit(query.limit + 1).offset(query.offset).all();
  const ids = states.slice(0, query.limit).map((state) => state.wordId);
  const words = ids.length ? await visibleVocabularyWords(includeDrafts, userId)
    .where((word) => and(word.id.in(ids), word.savedByUsers.some((saved) => and(saved.userId.eq(userId), saved.removedAt.isNull()))))
    .select("id", "text", "languageId", "level").all() : [];
  const byId = new Map(words.map((word) => [word.id, word]));
  const items = states.slice(0, query.limit).flatMap((state) => {
    const word = byId.get(state.wordId);
    return word ? [{
      word,
      phase: state.phase,
      intervalDays: state.intervalDays,
      nextReviewDate: state.nextReviewDate?.toString() ?? null,
      nextRetryAt: state.nextRetryAt?.toString() ?? null,
      pausedAt: state.pausedAt?.toString() ?? null,
    }] : [];
  });
  const hasMore = states.length > query.limit;
  return { items, hasMore, nextOffset: hasMore ? query.offset + query.limit : null };
}
