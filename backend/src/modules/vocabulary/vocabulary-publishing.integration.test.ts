import "dotenv/config";

import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";

import app from "../../app.ts";
import { db } from "../../prisma/db.ts";
import { seed } from "../../prisma/seed.ts";
import { assignRole } from "../../tests/helpers/assign-test-role.ts";
import { cleanupDatabase } from "../../tests/helpers/cleanup.ts";
import { createTestLanguage } from "../../tests/helpers/create-test-language.ts";

describe("Vocabulary publishing", () => {
  const password = "password123";
  let editorToken: string;

  async function createAccount(prefix: string, role?: string) {
    const unique = randomUUID().replaceAll("-", "");
    const credentials = {
      email: `${prefix}-${unique}@test.com`,
      username: `${prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 10)}_${unique.slice(0, 10)}`,
      password,
    };
    const registered = await request(app).post("/api/auth/register").send(credentials);
    expect(registered.status).toBe(201);
    if (role) await assignRole(registered.body.user.id, role);
    const loggedIn = await request(app).post("/api/auth/login").send({
      email: credentials.email,
      password,
    });
    expect(loggedIn.status).toBe(200);
    return { id: registered.body.user.id as string, token: loggedIn.body.accessToken as string };
  }

  async function createDraft(token: string, text = `word-${randomUUID()}`) {
    const english = await createTestLanguage({ code: "en", name: "English" });
    const persian = await createTestLanguage({ code: "fa", name: "Persian" });
    const response = await request(app)
      .post("/api/vocabulary/words")
      .set("Authorization", `Bearer ${token}`)
      .send({
        text,
        languageId: english.id,
        level: "A1",
        definitions: [{ partOfSpeech: "NOUN", meaning: "A useful definition" }],
        translations: [{ languageId: persian.id, text: "ترجمه" }],
        examples: [{ sentence: "An example sentence.", translation: "یک جمله نمونه." }],
      });
    expect(response.status).toBe(201);
    return response.body as { id: string; text: string; status: string };
  }

  async function publish(token: string, wordId: string) {
    return request(app)
      .patch(`/api/vocabulary/words/${wordId}/publish`)
      .set("Authorization", `Bearer ${token}`);
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
    const editor = await createAccount("vocab-publisher", "EDITOR");
    editorToken = editor.token;
  });

  it("requires authentication and vocabulary.publish", async () => {
    const word = await createDraft(editorToken);
    expect((await request(app).patch(`/api/vocabulary/words/${word.id}/publish`)).status).toBe(401);

    const student = await createAccount("vocab-student");
    const response = await publish(student.token, word.id);
    expect(response.status).toBe(403);
  });

  it("validates UUIDs and returns 404 for a missing word", async () => {
    expect((await publish(editorToken, "not-a-uuid")).status).toBe(400);
    expect((await publish(editorToken, randomUUID())).status).toBe(404);
  });

  it("publishes a complete draft, returns its details, and safely accepts retries", async () => {
    const draft = await createDraft(editorToken);

    const first = await publish(editorToken, draft.id);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ id: draft.id, status: "PUBLISHED" });
    expect(first.body.definitions).toEqual([
      expect.objectContaining({ partOfSpeech: "NOUN", meaning: "A useful definition" }),
    ]);
    expect(first.body.translations).toEqual([
      expect.objectContaining({ text: "ترجمه" }),
    ]);
    expect(first.body.examples).toEqual([
      expect.objectContaining({ sentence: "An example sentence." }),
    ]);

    const retry = await publish(editorToken, draft.id);
    expect(retry.status).toBe(200);
    expect(retry.body.id).toBe(first.body.id);
    expect(await db.orm.public.Definition.where({ wordId: draft.id }).all()).toHaveLength(1);
    expect(await db.orm.public.Translation.where({ wordId: draft.id }).all()).toHaveLength(1);
    expect(await db.orm.public.ExampleSentence.where({ wordId: draft.id }).all()).toHaveLength(1);
  });

  it("rejects blank words and drafts without a usable definition", async () => {
    const language = await createTestLanguage({ code: "en", name: "English" });
    const blankWord = await db.orm.public.Word.create({ text: "   ", languageId: language.id, status: "DRAFT" });
    const blankTextResult = await publish(editorToken, blankWord.id);
    expect(blankTextResult.status).toBe(400);

    const wordWithoutDefinition = await db.orm.public.Word.create({
      text: "incomplete",
      languageId: language.id,
      status: "DRAFT",
    });
    await db.orm.public.Definition.create({
      wordId: wordWithoutDefinition.id,
      partOfSpeech: " ",
      meaning: "meaning without a part of speech",
    });
    const incompleteResult = await publish(editorToken, wordWithoutDefinition.id);
    expect(incompleteResult.status).toBe(400);
  });

  it("rejects unsupported status transitions with 409", async () => {
    const language = await createTestLanguage({ code: "en", name: "English" });
    const archivedWord = await db.orm.public.Word.create({
      text: "archived",
      languageId: language.id,
      status: "ARCHIVED",
    });
    const response = await publish(editorToken, archivedWord.id);
    expect(response.status).toBe(409);
  });

  it("keeps drafts hidden and returns full details after publication", async () => {
    const student = await createAccount("vocab-learner");
    const anotherStudent = await createAccount("vocab-other-learner");
    const draft = await createDraft(editorToken);

    const hiddenDetail = await request(app)
      .get(`/api/vocabulary/words/${draft.id}`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(hiddenDetail.status).toBe(404);

    const hiddenSave = await request(app)
      .post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${student.token}`)
      .send({ wordId: draft.id });
    expect(hiddenSave.status).toBe(404);

    expect((await publish(editorToken, draft.id)).status).toBe(200);

    const list = await request(app)
      .get(`/api/vocabulary/words?search=${encodeURIComponent(draft.text)}`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(list.status).toBe(200);
    expect(list.body.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: draft.id })]));

    const detail = await request(app)
      .get(`/api/vocabulary/words/${draft.id}`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({
      id: draft.id,
      definitions: [expect.objectContaining({ meaning: "A useful definition" })],
      translations: [expect.objectContaining({ text: "ترجمه" })],
      examples: [expect.objectContaining({ sentence: "An example sentence." })],
    });

    const saved = await request(app)
      .post("/api/vocabulary/inventory")
      .set("Authorization", `Bearer ${student.token}`)
      .send({ wordId: draft.id });
    expect(saved.status).toBe(200);

    const practice = (token: string, correct: boolean) => request(app)
      .post("/api/practice-events")
      .set("Authorization", `Bearer ${token}`)
      .send({ wordId: draft.id, idempotencyKey: randomUUID(), activityType: "RECALL", result: { correct } });
    const ownPractice = await practice(student.token, true);
    const otherPractice = await practice(anotherStudent.token, false);
    expect(ownPractice.status).toBe(201);
    expect(otherPractice.status).toBe(201);

    const inventoryDetail = await request(app)
      .get(`/api/vocabulary/inventory/${draft.id}`)
      .set("Authorization", `Bearer ${student.token}`);
    expect(inventoryDetail.status).toBe(200);
    expect(inventoryDetail.body.savedAt).toBeTruthy();
    expect(inventoryDetail.body.word.definitions).toHaveLength(1);
    expect(inventoryDetail.body.practiceHistory.events.map((event: { id: string }) => event.id))
      .toEqual([ownPractice.body.id]);
  });

  it("rejects an invalid translation language and rolls back earlier related inserts", async () => {
    const english = await createTestLanguage({ code: "en", name: "English" });
    const persian = await createTestLanguage({ code: "fa", name: "Persian" });
    const uniqueText = `translation-failure-${randomUUID()}`;
    const response = await request(app)
      .post("/api/vocabulary/words")
      .set("Authorization", `Bearer ${editorToken}`)
      .send({
        text: uniqueText,
        languageId: english.id,
        definitions: [{ partOfSpeech: "NOUN", meaning: "Must roll back" }],
        translations: [
          { languageId: persian.id, text: "Valid first translation" },
          { languageId: randomUUID(), text: "Invalid second translation" },
        ],
        examples: [{ sentence: "Must also roll back" }],
      });

    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Translation language not found");
    expect(await db.orm.public.Word.where({ text: uniqueText }).first()).toBeNull();
    expect(await db.orm.public.Translation.where({ text: "Valid first translation" }).all()).toHaveLength(0);
  });
});
