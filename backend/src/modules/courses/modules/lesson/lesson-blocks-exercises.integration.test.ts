import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../../../app.ts";
import { seed } from "../../../../prisma/seed.ts";
import { assignRole } from "../../../../tests/helpers/assign-test-role.ts";
import { cleanupDatabase } from "../../../../tests/helpers/cleanup.ts";
import { createTestLanguage } from "../../../../tests/helpers/create-test-language.ts";

describe("Lesson blocks and exercise preparation", () => {
  const password = "password123";
  let owner: { id: string; token: string };

  async function createEditor(prefix: string) {
    const unique = randomUUID().replaceAll("-", "");
    const usernamePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 17);
    const credentials = { email: `${prefix}-${unique}@test.com`, username: `${usernamePrefix}_${unique.slice(0, 12)}`, password, firstName: prefix, lastName: "Test" };
    const registered = await request(app).post("/api/auth/register").send(credentials);
    expect(registered.status).toBe(201);
    const id = registered.body.user.id as string;
    await assignRole(id, "EDITOR");
    const login = await request(app).post("/api/auth/login").send({ email: credentials.email, password });
    expect(login.status).toBe(200);
    return { id, token: login.body.accessToken as string };
  }

  async function createLesson() {
    const course = await request(app).post("/api/courses").set("Authorization", `Bearer ${owner.token}`).send({ title: "Content course" });
    expect(course.status).toBe(201);
    const module = await request(app).post(`/api/courses/${course.body.id}/modules`).set("Authorization", `Bearer ${owner.token}`).send({ title: "Content module", order: 1 });
    expect(module.status).toBe(201);
    const lesson = await request(app).post(`/api/course-modules/${module.body.id}/lessons`).set("Authorization", `Bearer ${owner.token}`).send({ title: "Content lesson", order: 1 });
    expect(lesson.status).toBe(201);
    return { courseId: course.body.id as string, lessonId: lesson.body.id as string };
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
    owner = await createEditor("blocks-owner");
  });

  it("allows owners and course editors to create lesson blocks", async () => {
    const { courseId, lessonId } = await createLesson();
    const editor = await createEditor("blocks-editor");
    const invited = await request(app).post(`/api/courses/${courseId}/members`).set("Authorization", `Bearer ${owner.token}`).send({ userId: editor.id, role: "EDITOR" });
    expect(invited.status).toBe(201);
    for (const token of [owner.token, editor.token]) {
      const response = await request(app).post(`/api/lessons/${lessonId}/blocks`).set("Authorization", `Bearer ${token}`).send({ type: "TEXT", content: "Introduction", order: token === owner.token ? 0 : 1 });
      expect(response.status).toBe(201);
    }
  });

  it("returns lesson blocks in order", async () => {
    const { lessonId } = await createLesson();
    await request(app).post(`/api/lessons/${lessonId}/blocks`).set("Authorization", `Bearer ${owner.token}`).send({ type: "TEXT", content: "Second", order: 2 });
    await request(app).post(`/api/lessons/${lessonId}/blocks`).set("Authorization", `Bearer ${owner.token}`).send({ type: "IMAGE", content: "https://cdn.example.test/lesson-image.webp", order: 1 });
    const response = await request(app).get(`/api/lessons/${lessonId}/blocks`).set("Authorization", `Bearer ${owner.token}`);
    expect(response.status).toBe(200);
    expect(response.body.map((block: { order: number }) => block.order)).toEqual([1, 2]);
  });

  it("rejects invalid block type and order", async () => {
    const { lessonId } = await createLesson();
    const response = await request(app).post(`/api/lessons/${lessonId}/blocks`).set("Authorization", `Bearer ${owner.token}`).send({ type: "UNKNOWN", content: " ", order: -1 });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Validation failed");
  });

  it("stores and lists flexible lesson exercises", async () => {
    const { lessonId } = await createLesson();
    const data = { type: "MULTIPLE_CHOICE", question: "Apple means?", options: ["fruit", "animal"], answer: "fruit" };
    const created = await request(app).post(`/api/lessons/${lessonId}/exercises`).set("Authorization", `Bearer ${owner.token}`).send({ type: "VOCABULARY", data });
    expect(created.status).toBe(201);
    expect(created.body.data).toEqual(data);
    const list = await request(app).get(`/api/lessons/${lessonId}/exercises`).set("Authorization", `Bearer ${owner.token}`);
    expect(list.status).toBe(200);
    expect(list.body[0].id).toBe(created.body.id);
  });

  it("lets a course editor add vocabulary to a lesson", async () => {
    const { courseId, lessonId } = await createLesson();
    const editor = await createEditor("blocks-vocab-editor");
    const invited = await request(app).post(`/api/courses/${courseId}/members`).set("Authorization", `Bearer ${owner.token}`).send({ userId: editor.id, role: "EDITOR" });
    expect(invited.status).toBe(201);
    const language = await createTestLanguage({ code: "en", name: "English" });
    const word = await request(app).post("/api/vocabulary/words").set("Authorization", `Bearer ${editor.token}`).send({
      text: "apple",
      languageId: language.id,
      level: "A1",
      definitions: [{ partOfSpeech: "NOUN", meaning: "A fruit" }],
    });
    expect(word.status).toBe(201);
    const linked = await request(app).post(`/api/lessons/${lessonId}/vocabulary`).set("Authorization", `Bearer ${editor.token}`).send({ wordId: word.body.id, order: 0 });
    expect(linked.status).toBe(201);
    const list = await request(app).get(`/api/lessons/${lessonId}/vocabulary`).set("Authorization", `Bearer ${owner.token}`);
    expect(list.status).toBe(200);
    expect(list.body[0]).toMatchObject({ wordId: word.body.id, order: 0 });
  });

  it("enforces exercise permission and course membership", async () => {
    const { lessonId } = await createLesson();
    const unrelated = await createEditor("blocks-unrelated");
    const response = await request(app).post(`/api/lessons/${lessonId}/exercises`).set("Authorization", `Bearer ${unrelated.token}`).send({ type: "GRAMMAR", data: { question: "Choose" } });
    expect(response.status).toBe(403);
  });
});
