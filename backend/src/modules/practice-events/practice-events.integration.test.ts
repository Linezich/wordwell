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

describe("Practice events", () => {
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

  async function createWord(status = "PUBLISHED") {
    const language = await createTestLanguage({ code: "en", name: "English" });
    return db.orm.public.Word.create({
      text: `word-${randomUUID()}`,
      languageId: language.id,
      status,
    });
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
  });

  it("allows an authenticated user to record practice for a visible word", async () => {
    const user = await createUser("practice-owner");
    const word = await createWord();
    const idempotencyKey = randomUUID();
    const response = await request(app)
      .post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ wordId: word.id, idempotencyKey, activityType: "RECOGNITION", result: { correct: true, confidence: "HIGH" } });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      userId: user.id,
      wordId: word.id,
      idempotencyKey,
      activityType: "RECOGNITION",
      payloadVersion: 1,
      result: { correct: true, confidence: "HIGH" },
    });
  });

  it("rejects practice for a word the user cannot access", async () => {
    const user = await createUser("practice-student");
    const draftWord = await createWord("DRAFT");
    const response = await request(app)
      .post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ wordId: draftWord.id, idempotencyKey: randomUUID(), activityType: "RECALL", result: { correct: false } });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Word not found");
  });

  it("returns only the authenticated user's event history", async () => {
    const firstUser = await createUser("practice-first");
    const secondUser = await createUser("practice-second");
    const word = await createWord();

    const created = await request(app)
      .post("/api/practice-events")
      .set("Authorization", `Bearer ${firstUser.token}`)
      .send({
        userId: secondUser.id,
        wordId: word.id,
        idempotencyKey: randomUUID(),
        activityType: "RECALL",
        result: { correct: false, response: "aple" },
      });
    expect(created.status).toBe(201);
    expect(created.body.userId).toBe(firstUser.id);

    const firstHistory = await request(app)
      .get("/api/practice-events")
      .set("Authorization", `Bearer ${firstUser.token}`);
    expect(firstHistory.status).toBe(200);
    expect(firstHistory.body.events).toHaveLength(1);
    expect(firstHistory.body.events[0].userId).toBe(firstUser.id);
    expect(firstHistory.body.nextCursor).toBeNull();

    const secondHistory = await request(app)
      .get("/api/practice-events")
      .set("Authorization", `Bearer ${secondUser.token}`);
    expect(secondHistory.status).toBe(200);
    expect(secondHistory.body.events).toHaveLength(0);
    expect(secondHistory.body.nextCursor).toBeNull();
  });

  it("rejects invalid event data", async () => {
    const user = await createUser("practice-invalid");
    const word = await createWord();
    const response = await request(app)
      .post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ wordId: word.id, idempotencyKey: randomUUID(), activityType: "  ", result: { correct: true } });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Validation failed");
  });

  it("returns the original event on a retry and rejects a key reused for different data", async () => {
    const user = await createUser("practice-retry");
    const word = await createWord();
    const idempotencyKey = randomUUID();
    const input = {
      wordId: word.id,
      idempotencyKey,
      activityType: "RECALL",
      result: { correct: false, response: "aple" },
    };
    const first = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`).send(input);
    const retry = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`).send(input);

    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(retry.body.id).toBe(first.body.id);

    const conflict = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ ...input, result: { correct: true, response: "apple" } });
    expect(conflict.status).toBe(409);

    const history = await request(app).get("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`);
    expect(history.body.events).toHaveLength(1);
  });

  it("validates supported activity payloads and the payload version", async () => {
    const user = await createUser("practice-payload");
    const word = await createWord();
    const base = { wordId: word.id, idempotencyKey: randomUUID() };

    const unsupportedType = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ ...base, activityType: "FLASHCARD", result: { correct: true } });
    expect(unsupportedType.status).toBe(400);

    const invalidPayload = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ ...base, idempotencyKey: randomUUID(), activityType: "TRANSLATION", result: { correct: true } });
    expect(invalidPayload.status).toBe(400);

    const unsupportedVersion = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ ...base, idempotencyKey: randomUUID(), payloadVersion: 2, activityType: "RECALL", result: { correct: true } });
    expect(unsupportedVersion.status).toBe(400);
  });

  it("paginates word history with a stable timestamp and id order, including legacy events", async () => {
    const user = await createUser("practice-pages");
    const word = await createWord();
    const createdAt = Temporal.Instant.from("2025-01-01T00:00:00Z");
    const ids: string[] = [];

    for (let index = 0; index < 3; index++) {
      const event = await db.orm.public.PracticeEvent.create({
        id: randomUUID(),
        userId: user.id,
        wordId: word.id,
        idempotencyKey: null,
        activityType: "LEGACY_CARD",
        payloadVersion: 1,
        result: { correct: true },
        createdAt,
      });
      await db.orm.public.PracticeEvent.where({ id: event.id }).update({ createdAt });
      ids.push(event.id);
    }
    ids.sort((a, b) => b.localeCompare(a));

    const firstPage = await request(app).get(`/api/practice-events?wordId=${word.id}&limit=2`)
      .set("Authorization", `Bearer ${user.token}`);
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.events.map((event: { id: string }) => event.id)).toEqual([ids[0], ids[1]]);
    expect(firstPage.body.events[0].activityType).toBe("LEGACY_CARD");
    expect(firstPage.body.events[0].payloadVersion).toBe(1);
    expect(firstPage.body.nextCursor).toEqual(expect.any(String));

    const secondPage = await request(app).get(
      `/api/practice-events?wordId=${word.id}&limit=2&cursor=${encodeURIComponent(firstPage.body.nextCursor)}`,
    ).set("Authorization", `Bearer ${user.token}`);
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.events.map((event: { id: string }) => event.id)).toEqual([ids[2]]);
    expect(secondPage.body.nextCursor).toBeNull();
  });

  it("rejects invalid or oversized history pagination", async () => {
    const user = await createUser("practice-pagination");
    const response = await request(app).get("/api/practice-events?limit=101")
      .set("Authorization", `Bearer ${user.token}`);
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Validation failed");
  });
  it("returns a practice event belonging to the authenticated user", async () => {
  const user = await createUser("practice-detail");
  const word = await createWord();

  // Arrange: create an event first.
  const created = await request(app)
    .post("/api/practice-events")
    .set("Authorization", `Bearer ${user.token}`)
    .send({
      wordId: word.id,
      idempotencyKey: randomUUID(),
      activityType: "RECALL",
      result: { correct: true },
    });

  expect(created.status).toBe(201);

  // Act: request that event by its ID.
  const response = await request(app)
    .get(`/api/practice-events/${created.body.id}`)
    .set("Authorization", `Bearer ${user.token}`);
console.log("Response body:", response.body);

  // Assert: verify the result.
  expect(response.status).toBe(200);
  expect(response.body.id).toBe(created.body.id);
  expect(response.body.userId).toBe(user.id);
  expect(response.body.wordId).toBe(word.id);
});
});
