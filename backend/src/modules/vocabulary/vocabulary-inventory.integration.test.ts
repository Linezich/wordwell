import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../app.ts";
import { db } from "../../prisma/db.ts";
import { seed } from "../../prisma/seed.ts";
import { cleanupDatabase } from "../../tests/helpers/cleanup.ts";
import { createTestLanguage } from "../../tests/helpers/create-test-language.ts";

describe("Vocabulary inventory", () => {
  const password = "password123";

  async function createUser(prefix: string) {
    const unique = randomUUID().replaceAll("-", "");
    const credentials = {
      email: `${prefix}-${unique}@test.com`,
      username: `${prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 10)}_${unique.slice(0, 10)}`,
      password,
    };
    const registered = await request(app).post("/api/auth/register").send(credentials);
    expect(registered.status).toBe(201);
    const login = await request(app).post("/api/auth/login").send({ email: credentials.email, password });
    expect(login.status).toBe(200);
    return { id: registered.body.user.id as string, token: login.body.accessToken as string };
  }

  async function createWord(text: string, status = "PUBLISHED") {
    const language = await createTestLanguage({ code: "en", name: "English" });
    return db.orm.public.Word.create({ text, languageId: language.id, status });
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
  });

  it("isolates inventories and removes only membership while preserving word and practice history", async () => {
    const alice = await createUser("inventory-alice");
    const bob = await createUser("inventory-bob");
    const word = await createWord(`apple-${randomUUID()}`);

    const saved = await request(app).post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${alice.token}`).send({ wordId: word.id, userId: bob.id });
    const retriedSave = await request(app).post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${alice.token}`).send({ wordId: word.id });
    expect(saved.status).toBe(200);
    expect(retriedSave.status).toBe(200);
    expect(retriedSave.body.id).toBe(saved.body.id);
    expect(saved.body.userId).toBe(alice.id);

    const bobSaved = await request(app).post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${bob.token}`).send({ wordId: word.id });
    expect(bobSaved.status).toBe(200);
    expect(bobSaved.body.userId).toBe(bob.id);
    expect(bobSaved.body.id).not.toBe(saved.body.id);

    const bobInventory = await request(app).get("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobInventory.status).toBe(200);
    expect(bobInventory.body.items).toHaveLength(1);
    expect(bobInventory.body.items[0].word.id).toBe(word.id);

    const practice = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ wordId: word.id, idempotencyKey: randomUUID(), activityType: "RECALL", result: { correct: true } });
    expect(practice.status).toBe(201);

    const removed = await request(app).delete(`/api/vocabulary/inventory/${word.id}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ success: true });

    const aliceInventory = await request(app).get("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(aliceInventory.body.items).toHaveLength(0);
    expect(await db.orm.public.Word.where({ id: word.id }).first()).not.toBeNull();
    const bobInventoryAfterRemoval = await request(app).get("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobInventoryAfterRemoval.status).toBe(200);
    expect(bobInventoryAfterRemoval.body.items).toHaveLength(1);
    expect(bobInventoryAfterRemoval.body.items[0].word.id).toBe(word.id);

    const historyAfterRemoval = await request(app).get(`/api/practice-events?wordId=${word.id}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(historyAfterRemoval.status).toBe(200);
    expect(historyAfterRemoval.body.events).toHaveLength(1);
    expect(historyAfterRemoval.body.events[0].id).toBe(practice.body.id);

    const savedAgain = await request(app).post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${alice.token}`).send({ wordId: word.id });
    expect(savedAgain.status).toBe(200);
    const inventoryAgain = await request(app).get("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(inventoryAgain.body.items).toHaveLength(1);
    expect(inventoryAgain.body.items[0].word.id).toBe(word.id);

    const historyAfterResave = await request(app).get(`/api/practice-events?wordId=${word.id}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(historyAfterResave.body.events).toHaveLength(1);
    expect(historyAfterResave.body.events[0].id).toBe(practice.body.id);
  });

  it("rejects saving a word the user cannot access", async () => {
    const student = await createUser("inventory-student");
    const draftWord = await createWord(`draft-${randomUUID()}`, "DRAFT");
    const response = await request(app).post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${student.token}`).send({ wordId: draftWord.id });
    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Word not found");
  });

  it("searches and paginates only the current user's saved words", async () => {
    const alice = await createUser("inventory-search");
    const bob = await createUser("inventory-other");
    const apple = await createWord(`apple-${randomUUID()}`);
    const apricot = await createWord(`apricot-${randomUUID()}`);
    const banana = await createWord(`banana-${randomUUID()}`);

    for (const word of [apple, apricot]) {
      const saved = await request(app).post("/api/vocabulary/inventory")
        .set("Authorization", `Bearer ${alice.token}`).send({ wordId: word.id });
      expect(saved.status).toBe(200);
    }
    await request(app).post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${bob.token}`).send({ wordId: banana.id });

    const firstPage = await request(app).get("/api/vocabulary/inventory?search=AP&limit=1")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.items).toHaveLength(1);
    expect(firstPage.body.items[0].word.id).toBe(apple.id);
    expect(firstPage.body.pagination).toMatchObject({ limit: 1, offset: 0, total: 2, hasMore: true });

    const secondPage = await request(app).get("/api/vocabulary/inventory?search=ap&limit=1&offset=1")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.items).toHaveLength(1);
    expect(secondPage.body.items[0].word.id).toBe(apricot.id);
    expect(secondPage.body.pagination).toMatchObject({ limit: 1, offset: 1, total: 2, hasMore: false });

    const pastLastPage = await request(app).get("/api/vocabulary/inventory?search=ap&limit=1&offset=2")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(pastLastPage.status).toBe(200);
    expect(pastLastPage.body.items).toEqual([]);
    expect(pastLastPage.body.pagination).toMatchObject({ limit: 1, offset: 2, total: 2, hasMore: false });

    // The word is saved by Bob, but must not appear in Alice's results or count.
    const otherUsersWord = await request(app).get("/api/vocabulary/inventory?search=banana")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(otherUsersWord.status).toBe(200);
    expect(otherUsersWord.body.items).toEqual([]);
    expect(otherUsersWord.body.pagination.total).toBe(0);

    const invalidLimit = await request(app).get("/api/vocabulary/inventory?limit=101")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(invalidLimit.status).toBe(400);
  });

  it("returns a saved word with only the authenticated user's practice history", async () => {
    const alice = await createUser("inventory-detail-alice");
    const bob = await createUser("inventory-detail-bob");
    const word = await createWord(`recall-${randomUUID()}`);

    const save = await request(app).post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${alice.token}`).send({ wordId: word.id });
    expect(save.status).toBe(200);

    const alicePractice = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ wordId: word.id, idempotencyKey: randomUUID(), activityType: "RECALL", result: { correct: true } });
    const bobPractice = await request(app).post("/api/practice-events")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({ wordId: word.id, idempotencyKey: randomUUID(), activityType: "RECALL", result: { correct: false } });
    expect(alicePractice.status).toBe(201);
    expect(bobPractice.status).toBe(201);

    const detail = await request(app).get(`/api/vocabulary/inventory/${word.id}?limit=1`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.word.id).toBe(word.id);
    expect(detail.body.savedAt).toBeTruthy();
    expect(detail.body.practiceHistory.events).toHaveLength(1);
    expect(detail.body.practiceHistory.events[0].id).toBe(alicePractice.body.id);

    const notSavedForBob = await request(app).get(`/api/vocabulary/inventory/${word.id}`)
      .set("Authorization", `Bearer ${bob.token}`);
    expect(notSavedForBob.status).toBe(404);

    const invalidLimit = await request(app).get(`/api/vocabulary/inventory/${word.id}?limit=101`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(invalidLimit.status).toBe(400);
  });
});
