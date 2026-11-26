import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../app.ts";
import { db } from "../../prisma/db.ts";
import { seed } from "../../prisma/seed.ts";
import { cleanupDatabase } from "../../tests/helpers/cleanup.ts";
import { createTestLanguage } from "../../tests/helpers/create-test-language.ts";

async function createAccount(prefix: string) {
  const unique = randomUUID().replaceAll("-", "");
  const credentials = {
    email: `${prefix}-${unique}@test.com`,
    username: `${prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 14)}_${unique.slice(0, 12)}`,
    password: "password123",
  };
  const registered = await request(app).post("/api/auth/register").send(credentials);
  expect(registered.status).toBe(201);
  const login = await request(app).post("/api/auth/login")
    .send({ email: credentials.email, password: credentials.password });
  expect(login.status).toBe(200);
  return { id: registered.body.user.id as string, token: login.body.accessToken as string };
}

describe("Personal vocabulary data", () => {
  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
  });

  it("isolates preferences, familiarity, notes, and mnemonics per learner", async () => {
    const alice = await createAccount("personal-alice");
    const bob = await createAccount("personal-bob");
    const language = await createTestLanguage({ code: "en", name: "English" });
    const word = await db.orm.public.Word.create({
      text: `personal-${randomUUID()}`,
      languageId: language.id,
      status: "PUBLISHED",
      level: "A1",
    });
    await db.orm.public.UserWord.create({ userId: alice.id, wordId: word.id });
    await db.orm.public.UserWord.create({ userId: bob.id, wordId: word.id });

    const path = `/api/users/me/words/${word.id}`;
    const initial = await request(app).get(`${path}/preferences`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(initial.status).toBe(200);
    expect(initial.body).toMatchObject({ importance: null, usefulness: null, wantsToLearn: null });

    const preferences = await request(app).put(`${path}/preferences`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ importance: 4, usefulness: 5, wantsToLearn: true });
    expect(preferences.status).toBe(200);
    expect(preferences.body).toMatchObject({ importance: 4, usefulness: 5, wantsToLearn: true });

    const familiarity = await request(app).put(`${path}/familiarity`)
      .set("Authorization", `Bearer ${alice.token}`).send({ known: true });
    expect(familiarity.status).toBe(200);
    expect(familiarity.body.known).toBe(true);

    const notes = await request(app).put(`${path}/notes`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ notes: "Personal context", mnemonic: "A private memory aid" });
    expect(notes.status).toBe(200);
    const partialNotes = await request(app).put(`${path}/notes`)
      .set("Authorization", `Bearer ${alice.token}`).send({ notes: "Updated context" });
    expect(partialNotes.body).toMatchObject({ notes: "Updated context", mnemonic: "A private memory aid" });

    const removed = await request(app).delete(`/api/vocabulary/inventory/${word.id}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(removed.status).toBe(200);
    expect(await db.orm.public.UserWord.where({ userId: alice.id, wordId: word.id }).first())
      .toMatchObject({ removedAt: expect.anything(), notes: "Updated context", mnemonic: "A private memory aid" });
    expect((await request(app).get(`${path}/notes`).set("Authorization", `Bearer ${alice.token}`)).status).toBe(404);
    const savedAgain = await request(app).post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${alice.token}`).send({ wordId: word.id });
    expect(savedAgain.status).toBe(200);
    expect((await request(app).get(`${path}/notes`).set("Authorization", `Bearer ${alice.token}`)).body)
      .toMatchObject({ notes: "Updated context", mnemonic: "A private memory aid" });

    const knowledgeMap = await request(app).get("/api/vocabulary/knowledge-map")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(knowledgeMap.status).toBe(200);
    expect(knowledgeMap.body.summary.selfReportedKnown).toMatchObject({ available: true, count: 1 });
    // Marking a word as known moves it out of the learning queue.
    expect(knowledgeMap.body.summary.wantsToLearn).toMatchObject({ available: true, count: 0 });
    const group = await request(app).get("/api/vocabulary/knowledge-map/groups/A1?limit=100")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(group.status).toBe(200);
    const wordItem = group.body.items.find((item: { word: { id: string } }) => item.word.id === word.id);
    expect(wordItem).toBeDefined();
    expect(wordItem.relationship).toMatchObject({ selfReportedKnown: true, wantsToLearn: false });

    const bobPreferences = await request(app).get(`${path}/preferences`)
      .set("Authorization", `Bearer ${bob.token}`);
    const bobNotes = await request(app).get(`${path}/notes`)
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobPreferences.body).toMatchObject({ importance: null, usefulness: null, wantsToLearn: null });
    expect(bobNotes.body).toMatchObject({ notes: null, mnemonic: null });

    const clearedPreferences = await request(app).put(`${path}/preferences`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ importance: null, usefulness: null, wantsToLearn: null });
    expect(clearedPreferences.body).toMatchObject({ importance: null, usefulness: null, wantsToLearn: null });
    const clearedNotes = await request(app).put(`${path}/notes`)
      .set("Authorization", `Bearer ${alice.token}`).send({ notes: null, mnemonic: "" });
    expect(clearedNotes.body).toMatchObject({ notes: null, mnemonic: null });

    const cleared = await request(app).delete(`${path}/familiarity`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(cleared.status).toBe(200);
    expect(cleared.body.known).toBeNull();
    const clearedMap = await request(app).get("/api/vocabulary/knowledge-map")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(clearedMap.body.summary.selfReportedKnown.count).toBe(0);
  });

  it("requires the word to be in the learner's inventory and validates field bounds", async () => {
    const learner = await createAccount("personal-validation");
    const language = await createTestLanguage({ code: "en", name: "English" });
    const word = await db.orm.public.Word.create({
      text: `unsaved-${randomUUID()}`,
      languageId: language.id,
      status: "PUBLISHED",
    });
    const path = `/api/users/me/words/${word.id}`;
    const unsaved = await request(app).get(`${path}/notes`)
      .set("Authorization", `Bearer ${learner.token}`);
    expect(unsaved.status).toBe(404);

    const saved = await db.orm.public.UserWord.create({ userId: learner.id, wordId: word.id });
    expect(saved).toBeTruthy();
    const invalid = await request(app).put(`${path}/preferences`)
      .set("Authorization", `Bearer ${learner.token}`).send({ importance: 6 });
    expect(invalid.status).toBe(400);
    const empty = await request(app).put(`${path}/notes`)
      .set("Authorization", `Bearer ${learner.token}`).send({});
    expect(empty.status).toBe(400);

    const tooLong = await request(app).put(`${path}/notes`)
      .set("Authorization", `Bearer ${learner.token}`).send({ notes: "x".repeat(5001) });
    expect(tooLong.status).toBe(400);

    const draft = await db.orm.public.Word.create({
      text: `private-draft-${randomUUID()}`,
      languageId: language.id,
      status: "DRAFT",
    });
    await db.orm.public.UserWord.create({ userId: learner.id, wordId: draft.id });
    expect((await request(app).get(`/api/users/me/words/${draft.id}/preferences`)
      .set("Authorization", `Bearer ${learner.token}`)).status).toBe(404);
  });
});
