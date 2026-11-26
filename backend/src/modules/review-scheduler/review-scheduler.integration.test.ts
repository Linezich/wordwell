import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../app.ts";
import { db } from "../../prisma/db.ts";
import { seed } from "../../prisma/seed.ts";
import { cleanupDatabase } from "../../tests/helpers/cleanup.ts";
import { createTestLanguage } from "../../tests/helpers/create-test-language.ts";

describe("Review scheduler integration", () => {
  const password = "password123";

  async function createUser(prefix: string) {
    const unique = randomUUID().replaceAll("-", "");
    const credentials = {
      email: `${prefix}-${unique}@test.com`,
      username: `${prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 14)}_${unique.slice(0, 12)}`,
      password,
    };
    const registered = await request(app).post("/api/auth/register").send(credentials);
    expect(registered.status).toBe(201);
    const login = await request(app).post("/api/auth/login").send({ email: credentials.email, password });
    expect(login.status).toBe(200);
    return { id: registered.body.user.id as string, token: login.body.accessToken as string };
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
  });

  it("applies a RECALL event once and leaves other practice types outside scheduler state", async () => {
    const user = await createUser("review-event");
    const language = await createTestLanguage({ code: "en", name: "English" });
    const word = await db.orm.public.Word.create({ text: `word-${randomUUID()}`, languageId: language.id, status: "PUBLISHED" });
    await db.orm.public.UserWord.create({ userId: user.id, wordId: word.id });
    const recognitionKey = randomUUID();

    const recognition = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ wordId: word.id, idempotencyKey: recognitionKey, activityType: "RECOGNITION", result: { correct: true } });
    expect(recognition.status).toBe(201);
    expect(await db.orm.public.UserWordReviewState.where({ userId: user.id, wordId: word.id }).first()).toBeNull();

    const input = {
      wordId: word.id,
      idempotencyKey: randomUUID(),
      activityType: "RECALL",
      result: { correct: true, confidence: "HIGH" },
    };
    const first = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`).send(input);
    expect(first.status).toBe(201);

    const firstState = await db.orm.public.UserWordReviewState.where({ userId: user.id, wordId: word.id }).first();
    expect(firstState).toMatchObject({ phase: "STEP_1", intervalDays: 1 });
    expect(firstState?.nextReviewDate?.toString()).toBe(
      Temporal.Instant.from(first.body.createdAt).toZonedDateTimeISO("UTC").toPlainDate().add({ days: 1 }).toString(),
    );

    const upcoming = await request(app).get("/api/review-scheduler/schedule")
      .set("Authorization", `Bearer ${user.token}`);
    expect(upcoming.status).toBe(200);
    expect(upcoming.body.items).toContainEqual(expect.objectContaining({
      word: expect.objectContaining({ id: word.id }),
      phase: "STEP_1",
      intervalDays: 1,
      nextReviewDate: firstState?.nextReviewDate?.toString(),
    }));

    const retry = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`).send(input);
    expect(retry.status).toBe(201);
    expect(retry.body.id).toBe(first.body.id);

    const afterRetry = await db.orm.public.UserWordReviewState.where({ userId: user.id, wordId: word.id }).first();
    expect(afterRetry).toMatchObject({
      phase: firstState?.phase,
      intervalDays: firstState?.intervalDays,
      qualifyingResults: firstState?.qualifyingResults,
    });
    expect(afterRetry?.nextReviewDate?.toString()).toBe(firstState?.nextReviewDate?.toString());
    const scheduleAfterRetry = await request(app).get("/api/review-scheduler/schedule")
      .set("Authorization", `Bearer ${user.token}`);
    expect(scheduleAfterRetry.status).toBe(200);
    expect(scheduleAfterRetry.body.items.filter((item: { word: { id: string } }) => item.word.id === word.id))
      .toHaveLength(1);
    const applications = await db.orm.public.PracticeEventReviewApplication
      .where({ practiceEventId: first.body.id })
      .all();
    expect(applications).toHaveLength(1);
  });

  it("returns only due and overdue reviews for visible words still in the user's inventory", async () => {
    const user = await createUser("review-queue");
    const otherUser = await createUser("review-other");
    await db.orm.public.User.where({ id: user.id }).update({ timeZone: "Asia/Tehran" });
    const language = await createTestLanguage({ code: "en", name: "English" });
    const createWord = (text: string, status = "PUBLISHED") => db.orm.public.Word.create({ text, languageId: language.id, status });

    const today = Temporal.Now.instant().toZonedDateTimeISO("Asia/Tehran").toPlainDate();
    const now = Temporal.Now.instant();
    const todayWord = await createWord(`today-${randomUUID()}`);
    const retryWord = await createWord(`retry-${randomUUID()}`);
    const overdueWord = await createWord(`overdue-${randomUUID()}`);
    const futureWord = await createWord(`future-${randomUUID()}`);
    const removedWord = await createWord(`removed-${randomUUID()}`);
    const hiddenWord = await createWord(`hidden-${randomUUID()}`, "DRAFT");
    const otherInventoryWord = await createWord(`other-${randomUUID()}`);
    const newWord = await createWord(`new-${randomUUID()}`);

    for (const word of [todayWord, retryWord, overdueWord, futureWord, removedWord, hiddenWord, newWord]) {
      await db.orm.public.UserWord.create({ userId: user.id, wordId: word.id });
    }
    await db.orm.public.UserWord.create({ userId: otherUser.id, wordId: otherInventoryWord.id });

    const createState = (
      userId: string,
      wordId: string,
      phase: string,
      nextReviewDate: Temporal.PlainDate | null,
      nextRetryAt: Temporal.Instant | null,
      intervalDays: number | null,
    ) => db.orm.public.UserWordReviewState.create({
      userId,
      wordId,
      phase,
      nextReviewDate,
      nextRetryAt,
      intervalDays,
      qualifyingResults: [],
    });

    await createState(user.id, todayWord.id, "STEP_3", today, null, 3);
    await createState(user.id, retryWord.id, "RETRY", null, now.subtract({ minutes: 1 }), 3);
    await createState(user.id, overdueWord.id, "ADAPTIVE", today.subtract({ days: 2 }), null, 17);
    await createState(user.id, futureWord.id, "ADAPTIVE", today.add({ days: 4 }), null, 17);
    await createState(user.id, removedWord.id, "STEP_1", today, null, 1);
    await db.orm.public.UserWord.where({ userId: user.id, wordId: removedWord.id }).delete();
    await createState(user.id, hiddenWord.id, "STEP_1", today, null, 1);
    await createState(otherUser.id, otherInventoryWord.id, "STEP_1", today, null, 1);

    const response = await request(app).get("/api/review-scheduler/queue?limit=1")
      .set("Authorization", `Bearer ${user.token}`);

    expect(response.status).toBe(200);
    expect(response.body.date).toBe(today.toString());
    expect(response.body.timeZone).toBe("Asia/Tehran");
    expect(response.body.newWords.items).toHaveLength(1);
    expect(response.body.newWords.items[0]).toMatchObject({ word: { id: newWord.id }, phase: "NEW" });
    expect(response.body.newWords.hasMore).toBe(false);
    expect(response.body.scheduled.items).toHaveLength(1);
    expect(response.body.scheduled.hasMore).toBe(true);
    expect(response.body.scheduled.nextOffset).toBe(1);
    expect(response.body.recovery.items.map((item: { word: { id: string } }) => item.word.id)).toEqual([overdueWord.id]);
    expect(response.body.recovery.hasMore).toBe(false);

    const nextPage = await request(app).get("/api/review-scheduler/queue?limit=1&scheduledOffset=1")
      .set("Authorization", `Bearer ${user.token}`);
    expect(nextPage.status).toBe(200);
    expect(nextPage.body.scheduled.items).toHaveLength(1);
    expect(nextPage.body.scheduled.hasMore).toBe(false);
    expect([
      response.body.scheduled.items[0].word.id,
      nextPage.body.scheduled.items[0].word.id,
    ].sort()).toEqual([todayWord.id, retryWord.id].sort());

    const returnedIds = [
      ...response.body.scheduled.items.map((item: { word: { id: string } }) => item.word.id),
      ...nextPage.body.scheduled.items.map((item: { word: { id: string } }) => item.word.id),
      ...response.body.recovery.items.map((item: { word: { id: string } }) => item.word.id),
    ];
    expect(returnedIds).not.toContain(futureWord.id);
    expect(returnedIds).not.toContain(removedWord.id);
    expect(returnedIds).not.toContain(hiddenWord.id);
    expect(returnedIds).not.toContain(otherInventoryWord.id);
    expect(returnedIds).not.toContain(newWord.id);
  });

  it("requires authentication and rejects invalid queue limits", async () => {
    const unauthenticated = await request(app).get("/api/review-scheduler/queue");
    expect(unauthenticated.status).toBe(401);

    const user = await createUser("review-validation");
    const invalid = await request(app).get("/api/review-scheduler/queue?limit=101")
      .set("Authorization", `Bearer ${user.token}`);
    expect(invalid.status).toBe(400);
    expect(invalid.body.message).toBe("Validation failed");
  });

  it("lets an authenticated user set only their own valid time zone", async () => {
    const user = await createUser("review-timezone");
    const otherUser = await createUser("review-timezone-other");

    const updated = await request(app).patch("/api/review-scheduler/time-zone")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ timeZone: "Asia/Tehran", userId: otherUser.id });
    expect(updated.status).toBe(200);
    expect(updated.body.timeZone).toBe("Asia/Tehran");
    expect((await db.orm.public.User.where({ id: user.id }).first())?.timeZone).toBe("Asia/Tehran");
    expect((await db.orm.public.User.where({ id: otherUser.id }).first())?.timeZone).toBe("UTC");

    const invalid = await request(app).patch("/api/review-scheduler/time-zone")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ timeZone: "Mars/Olympus" });
    expect(invalid.status).toBe(400);
  });

  it("pauses, resumes, and reschedules a saved review in the learner's time zone", async () => {
    const user = await createUser("review-controls");
    await db.orm.public.User.where({ id: user.id }).update({ timeZone: "Asia/Tehran" });
    const language = await createTestLanguage({ code: "en", name: "English" });
    const word = await db.orm.public.Word.create({
      text: `control-${randomUUID()}`,
      languageId: language.id,
      status: "PUBLISHED",
    });
    await db.orm.public.UserWord.create({ userId: user.id, wordId: word.id });
    const today = Temporal.Now.instant().toZonedDateTimeISO("Asia/Tehran").toPlainDate();
    const initialDate = today.add({ days: 1 });
    await db.orm.public.UserWordReviewState.create({
      userId: user.id,
      wordId: word.id,
      phase: "STEP_3",
      nextReviewDate: initialDate,
      intervalDays: 3,
      qualifyingResults: [],
    });

    const endpoint = `/api/review-scheduler/words/${word.id}`;
    const pause = await request(app).patch(`${endpoint}/pause`)
      .set("Authorization", `Bearer ${user.token}`).send({ paused: true });
    expect(pause.status).toBe(200);
    expect(pause.body.paused).toBe(true);

    const queueWhilePaused = await request(app).get("/api/review-scheduler/schedule")
      .set("Authorization", `Bearer ${user.token}`);
    expect(queueWhilePaused.body.items).toHaveLength(0);

    const paused = await request(app).get("/api/review-scheduler/paused")
      .set("Authorization", `Bearer ${user.token}`);
    expect(paused.status).toBe(200);
    expect(paused.body.items.map((item: { word: { id: string } }) => item.word.id)).toEqual([word.id]);

    const resume = await request(app).patch(`${endpoint}/pause`)
      .set("Authorization", `Bearer ${user.token}`).send({ paused: false });
    expect(resume.status).toBe(200);
    expect((await db.orm.public.UserWordReviewState.where({ userId: user.id, wordId: word.id }).first())?.nextReviewDate?.toString())
      .toBe(initialDate.toString());

    const targetDate = today.add({ days: 5 }).toString();
    const reschedule = await request(app).patch(`${endpoint}/reschedule`)
      .set("Authorization", `Bearer ${user.token}`).send({ date: targetDate });
    expect(reschedule.status).toBe(200);
    expect(reschedule.body.nextReviewDate).toBe(targetDate);
    const upcoming = await request(app).get("/api/review-scheduler/schedule")
      .set("Authorization", `Bearer ${user.token}`);
    expect(upcoming.body.items).toHaveLength(1);
    expect(upcoming.body.items[0]).toMatchObject({ word: { id: word.id }, nextReviewDate: targetDate, daysUntil: 5 });
  });

  it("filters unsaved and hidden reviews before applying upcoming-schedule pagination", async () => {
    const user = await createUser("review-upcoming-pagination");
    const language = await createTestLanguage({ code: "en", name: "English" });
    const today = Temporal.Now.instant().toZonedDateTimeISO("UTC").toPlainDate();
    const candidates = [
      { text: "unsaved-first", status: "PUBLISHED", days: 1, saved: false },
      { text: "hidden-second", status: "DRAFT", days: 2, saved: true },
      { text: "unsaved-third", status: "PUBLISHED", days: 3, saved: false },
      { text: "visible-fourth", status: "PUBLISHED", days: 4, saved: true },
    ];
    const visibleWordIds: string[] = [];

    for (const candidate of candidates) {
      const word = await db.orm.public.Word.create({
        text: `${candidate.text}-${randomUUID()}`,
        languageId: language.id,
        status: candidate.status,
      });
      if (candidate.saved) {
        await db.orm.public.UserWord.create({ userId: user.id, wordId: word.id });
      }
      if (candidate.text === "visible-fourth") visibleWordIds.push(word.id);
      await db.orm.public.UserWordReviewState.create({
        userId: user.id,
        wordId: word.id,
        phase: "STEP_3",
        nextReviewDate: today.add({ days: candidate.days }),
        intervalDays: 3,
        qualifyingResults: [],
      });
    }

    const response = await request(app).get("/api/review-scheduler/schedule?limit=1")
      .set("Authorization", `Bearer ${user.token}`);

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].word.id).toBe(visibleWordIds[0]);
    expect(response.body.hasMore).toBe(false);
    expect(response.body.nextOffset).toBeNull();
  });

  it("persists one stable daily selection of up to 25 saved, visible new words", async () => {
    const user = await createUser("daily-selection");
    await db.orm.public.User.where({ id: user.id }).update({ timeZone: "Asia/Tehran" });
    const language = await createTestLanguage({ code: "en", name: "English" });
    const publishedIds: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const word = await db.orm.public.Word.create({
        text: `daily-${index}-${randomUUID()}`,
        languageId: language.id,
        status: "PUBLISHED",
      });
      await db.orm.public.UserWord.create({ userId: user.id, wordId: word.id });
      publishedIds.push(word.id);
    }
    const draft = await db.orm.public.Word.create({
      text: `daily-draft-${randomUUID()}`,
      languageId: language.id,
      status: "DRAFT",
    });
    await db.orm.public.UserWord.create({ userId: user.id, wordId: draft.id });

    const endpoint = "/api/review-scheduler/daily-selection";
    const beforeCreate = await request(app).get(endpoint).set("Authorization", `Bearer ${user.token}`);
    expect(beforeCreate.status).toBe(200);
    expect(beforeCreate.body).toEqual({ selection: null });

    const [created, simultaneous] = await Promise.all([
      request(app).post(endpoint).set("Authorization", `Bearer ${user.token}`).send({ limit: 3 }),
      request(app).post(endpoint).set("Authorization", `Bearer ${user.token}`).send({ limit: 5 }),
    ]);
    expect(created.status).toBe(200);
    expect(simultaneous.status).toBe(200);
    expect(simultaneous.body).toEqual(created.body);
    expect(created.body.selection).toMatchObject({ timeZone: "Asia/Tehran" });
    // Both requests race to create the day's immutable selection. Whichever
    // request wins may set the initial limit, but later requests must return
    // that same selection instead of reshuffling or extending it.
    expect([3, 5]).toContain(created.body.selection.items.length);
    expect(created.body.selection.items.every((item: { word: { id: string } }) => publishedIds.includes(item.word.id))).toBe(true);

    const selectedWordId = created.body.selection.items[0].word.id as string;
    const changedPreferences = await request(app).put(`/api/users/me/words/${selectedWordId}/preferences`)
      .set("Authorization", `Bearer ${user.token}`)
      .send({ importance: 5, usefulness: 5, wantsToLearn: true });
    expect(changedPreferences.status).toBe(200);

    const repeated = await request(app).post(endpoint)
      .set("Authorization", `Bearer ${user.token}`).send({ limit: 5 });
    const retrieved = await request(app).get(endpoint).set("Authorization", `Bearer ${user.token}`);
    expect(repeated.body).toEqual(created.body);
    expect(retrieved.body).toEqual(created.body);

    await db.orm.public.User.where({ id: user.id }).update({ timeZone: "Pacific/Honolulu" });
    const afterTimeZoneChange = await request(app).get(endpoint).set("Authorization", `Bearer ${user.token}`);
    expect(afterTimeZoneChange.body).toEqual(created.body);

    const removedId = created.body.selection.items[0].word.id as string;
    await db.orm.public.UserWord.where({ userId: user.id, wordId: removedId }).delete();
    const afterRemoval = await request(app).get(endpoint).set("Authorization", `Bearer ${user.token}`);
    expect(afterRemoval.body.selection.items).toHaveLength(created.body.selection.items.length - 1);
    expect(afterRemoval.body.selection.items.some((item: { word: { id: string } }) => item.word.id === removedId)).toBe(false);

    const invalid = await request(app).post(endpoint)
      .set("Authorization", `Bearer ${user.token}`).send({ limit: 26 });
    expect(invalid.status).toBe(400);
  });

  it("samples eligible new, overdue, and future adaptive words while excluding scheduled, paused, and practised cards", async () => {
    const user = await createUser("daily-eligibility");
    await db.orm.public.User.where({ id: user.id }).update({ timeZone: "UTC" });
    const language = await createTestLanguage({ code: "en", name: "English" });
    const today = Temporal.Now.instant().toZonedDateTimeISO("UTC").toPlainDate();
    const now = Temporal.Now.instant();
    const makeSaved = async (label: string) => {
      const word = await db.orm.public.Word.create({
        text: `${label}-${randomUUID()}`,
        languageId: language.id,
        status: "PUBLISHED",
      });
      await db.orm.public.UserWord.create({ userId: user.id, wordId: word.id });
      return word;
    };
    const newWord = await makeSaved("daily-new");
    const overdue = await makeSaved("daily-overdue");
    const adaptive = await makeSaved("daily-adaptive");
    const introFuture = await makeSaved("daily-intro-future");
    const dueToday = await makeSaved("daily-due-today");
    const paused = await makeSaved("daily-paused");
    const practised = await makeSaved("daily-practised");
    const retryFuture = await makeSaved("daily-retry-future");
    const state = async (wordId: string, phase: string, nextReviewDate: Temporal.PlainDate | null, nextRetryAt: Temporal.Instant | null, pausedAt: Temporal.Instant | null = null) =>
      db.orm.public.UserWordReviewState.create({
        userId: user.id,
        wordId,
        phase,
        nextReviewDate,
        nextRetryAt,
        pausedAt,
        intervalDays: phase === "RETRY" ? 7 : phase === "ADAPTIVE" ? 14 : phase === "STEP_7" ? 7 : phase === "STEP_3" ? 3 : 1,
        qualifyingResults: [],
      });
    await Promise.all([
      state(overdue.id, "STEP_7", today.subtract({ days: 1 }), null),
      state(adaptive.id, "ADAPTIVE", today.add({ days: 5 }), null),
      state(introFuture.id, "STEP_3", today.add({ days: 3 }), null),
      state(dueToday.id, "STEP_1", today, null),
      state(paused.id, "ADAPTIVE", today.add({ days: 4 }), null, now),
      state(retryFuture.id, "RETRY", null, now.add({ minutes: 10 })),
      db.orm.public.PracticeEvent.create({
        userId: user.id,
        wordId: practised.id,
        activityType: "LISTENING",
        result: { correct: true },
      }),
    ]);

    const selected = await request(app).post("/api/review-scheduler/daily-selection")
      .set("Authorization", `Bearer ${user.token}`).send({ limit: 25 });
    expect(selected.status).toBe(200);
    expect(selected.body.selection.items.map((item: { word: { id: string } }) => item.word.id).sort())
      .toEqual([newWord.id, overdue.id, adaptive.id].sort());
    expect(selected.body.selection.items.map((item: { phase: string }) => item.phase).sort())
      .toEqual(["NEW", "STEP_7", "ADAPTIVE"].sort());

    await db.orm.public.UserWordReviewState.where({ userId: user.id, wordId: adaptive.id })
      .update({ pausedAt: now });
    const refreshed = await request(app).get("/api/review-scheduler/daily-selection")
      .set("Authorization", `Bearer ${user.token}`);
    expect(refreshed.body.selection.items.map((item: { word: { id: string } }) => item.word.id).sort())
      .toEqual([newWord.id, overdue.id].sort());
  });
});
