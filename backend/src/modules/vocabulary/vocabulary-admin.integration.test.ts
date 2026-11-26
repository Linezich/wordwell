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

const password = "password123";

async function createAccount(prefix: string, role?: string) {
  const unique = randomUUID().replaceAll("-", "");
  const credentials = {
    email: prefix + "-" + unique + "@test.com",
    username: prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 10) + "_" + unique.slice(0, 10),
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

describe("Vocabulary administration", () => {
  let adminToken: string;
  let editorToken: string;

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
    adminToken = (await createAccount("vocab-admin", "ADMIN")).token;
    editorToken = (await createAccount("vocab-editor", "EDITOR")).token;
  });

  async function createDraft(text: string) {
    const english = await createTestLanguage({ code: "en", name: "English" });
    const persian = await createTestLanguage({ code: "fa", name: "Persian" });
    const response = await request(app)
      .post("/api/vocabulary/words")
      .set("Authorization", "Bearer " + adminToken)
      .send({
        text,
        languageId: english.id,
        level: "A1",
        definitions: [{ partOfSpeech: "NOUN", meaning: "Original definition" }],
        translations: [{ languageId: persian.id, text: "ترجمه" }],
        examples: [{ sentence: "An example.", translation: "یک نمونه." }],
      });
    expect(response.status).toBe(201);
    return response.body as { id: string; text: string };
  }

  async function publish(wordId: string) {
    return request(app)
      .patch("/api/vocabulary/words/" + wordId + "/publish")
      .set("Authorization", "Bearer " + adminToken);
  }

  it("updates word fields and replaces only related collections included in the patch", async () => {
    const word = await createDraft("before-" + randomUUID());
    const response = await request(app)
      .patch("/api/vocabulary/words/" + word.id)
      .set("Authorization", "Bearer " + adminToken)
      .send({
        text: "updated-" + randomUUID(),
        definitions: [{ partOfSpeech: "VERB", meaning: "Updated definition" }],
      });

    expect(response.status).toBe(200);
    expect(response.body.text).toBeTruthy();
    expect(response.body.definitions).toEqual([
      expect.objectContaining({ partOfSpeech: "VERB", meaning: "Updated definition" }),
    ]);
    expect(response.body.translations).toEqual([
      expect.objectContaining({ text: "ترجمه" }),
    ]);
    expect(response.body.examples).toEqual([
      expect.objectContaining({ sentence: "An example." }),
    ]);
  });

  it("rejects invalid edits without changing the stored word", async () => {
    const word = await createDraft("stable-" + randomUUID());
    const response = await request(app)
      .patch("/api/vocabulary/words/" + word.id)
      .set("Authorization", "Bearer " + adminToken)
      .send({ text: "   ", definitions: [] });

    expect(response.status).toBe(400);
    expect((await db.orm.public.Word.where({ id: word.id }).first())?.text).toBe(word.text);
    expect(await db.orm.public.Definition.where({ wordId: word.id }).all()).toHaveLength(1);
  });

  it("archives a published word while preserving inventory and practice history", async () => {
    const student = await createAccount("vocab-learner");
    const word = await createDraft("archive-" + randomUUID());
    expect((await publish(word.id)).status).toBe(200);

    const saved = await request(app)
      .post("/api/vocabulary/inventory")
      .set("Authorization", "Bearer " + student.token)
      .send({ wordId: word.id });
    expect(saved.status).toBe(200);

    const practiced = await request(app)
      .post("/api/practice-events")
      .set("Authorization", "Bearer " + student.token)
      .send({
        wordId: word.id,
        idempotencyKey: randomUUID(),
        activityType: "RECALL",
        result: { correct: true, confidence: "MEDIUM" },
      });
    expect(practiced.status).toBe(201);

    const archived = await request(app)
      .delete("/api/vocabulary/words/" + word.id)
      .set("Authorization", "Bearer " + adminToken);
    expect(archived.status).toBe(200);
    expect(archived.body).toMatchObject({ id: word.id, status: "ARCHIVED" });

    expect(await db.orm.public.Word.where({ id: word.id }).first())
      .toMatchObject({ id: word.id, status: "ARCHIVED" });
    expect(await db.orm.public.UserWord.where({ userId: student.id, wordId: word.id }).first())
      .not.toBeNull();
    expect(await db.orm.public.PracticeEvent.where({ userId: student.id, wordId: word.id }).all())
      .toHaveLength(1);

    const hidden = await request(app)
      .get("/api/vocabulary/words/" + word.id)
      .set("Authorization", "Bearer " + student.token);
    expect(hidden.status).toBe(404);
  });

  it("requires the delete permission to archive vocabulary", async () => {
    const word = await createDraft("permission-" + randomUUID());
    const response = await request(app)
      .delete("/api/vocabulary/words/" + word.id)
      .set("Authorization", "Bearer " + editorToken);
    expect(response.status).toBe(403);
  });
});
