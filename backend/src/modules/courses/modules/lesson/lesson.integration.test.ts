import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../../../app.ts";
import { seed } from "../../../../prisma/seed.ts";
import { assignRole } from "../../../../tests/helpers/assign-test-role.ts";
import { cleanupDatabase } from "../../../../tests/helpers/cleanup.ts";

describe("Lessons", () => {
  let ownerToken: string;
  const password = "password123";

  async function createEditor(prefix: string) {
    const unique = randomUUID().replaceAll("-", "");
    const usernamePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 17);
    const credentials = {
      email: `${prefix}-${unique}@test.com`,
      username: `${usernamePrefix}_${unique.slice(0, 12)}`,
      password,
      firstName: prefix,
      lastName: "Test",
    };
    const registered = await request(app).post("/api/auth/register").send(credentials);
    expect(registered.status).toBe(201);
    await assignRole(registered.body.user.id, "EDITOR");
    const loggedIn = await request(app).post("/api/auth/login").send({ email: credentials.email, password });
    expect(loggedIn.status).toBe(200);
    return { token: loggedIn.body.accessToken as string };
  }

  async function createModule(token: string) {
    const course = await request(app).post("/api/courses").set("Authorization", `Bearer ${token}`).send({ title: "Lesson test course" });
    expect(course.status).toBe(201);
    const module = await request(app).post(`/api/courses/${course.body.id}/modules`).set("Authorization", `Bearer ${token}`).send({ title: "Lesson test module", order: 1 });
    expect(module.status).toBe(201);
    return module.body.id as string;
  }

  async function createLesson(token: string, moduleId: string) {
    return request(app).post(`/api/course-modules/${moduleId}/lessons`).set("Authorization", `Bearer ${token}`).send({ title: "Introduction", description: "First lesson", order: 1 });
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
    const owner = await createEditor("lesson-owner");
    ownerToken = owner.token;
  });

  it("allows the course owner to create a lesson", async () => {
    const moduleId = await createModule(ownerToken);
    const response = await createLesson(ownerToken, moduleId);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ title: "Introduction", moduleId, order: 1 });
  });

  it("lists lessons for a module", async () => {
    const moduleId = await createModule(ownerToken);
    const created = await createLesson(ownerToken, moduleId);
    expect(created.status).toBe(201);
    const response = await request(app).get(`/api/course-modules/${moduleId}/lessons`).set("Authorization", `Bearer ${ownerToken}`);
    expect(response.status).toBe(200);
    expect(response.body[0].id).toBe(created.body.id);
  });

  it("gets a lesson by id", async () => {
    const moduleId = await createModule(ownerToken);
    const created = await createLesson(ownerToken, moduleId);
    expect(created.status).toBe(201);
    const response = await request(app).get(`/api/lessons/${created.body.id}`).set("Authorization", `Bearer ${ownerToken}`);
    expect(response.status).toBe(200);
    expect(response.body.id).toBe(created.body.id);
  });

  it("rejects invalid lesson data", async () => {
    const moduleId = await createModule(ownerToken);
    const response = await request(app).post(`/api/course-modules/${moduleId}/lessons`).set("Authorization", `Bearer ${ownerToken}`).send({ title: "", order: 0 });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Validation failed");
  });

  it("returns 404 when the requested module does not exist", async () => {
    const response = await createLesson(ownerToken, randomUUID());
    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Course module not found");
  });

  it("prevents another editor from modifying the course owner's lesson", async () => {
    const moduleId = await createModule(ownerToken);
    const created = await createLesson(ownerToken, moduleId);
    expect(created.status).toBe(201);
    const editorB = await createEditor("lesson-editor-b");
    const response = await request(app).patch(`/api/lessons/${created.body.id}`).set("Authorization", `Bearer ${editorB.token}`).send({ title: "Changed" });
    expect(response.status).toBe(403);
    expect(response.body.message).toBe("You do not own this course");
  });

  it("returns 404 when a lesson does not exist", async () => {
    const response = await request(app).get(`/api/lessons/${randomUUID()}`).set("Authorization", `Bearer ${ownerToken}`);
    expect(response.status).toBe(404);
    expect(response.body.message).toBe("Lesson not found");
  });
});
