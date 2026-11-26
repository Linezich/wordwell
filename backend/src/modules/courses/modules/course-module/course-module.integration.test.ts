import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../../../app.ts";
import { assignRole } from "../../../../tests/helpers/assign-test-role.ts";
import { cleanupDatabase } from "../../../../tests/helpers/cleanup.ts";
import { seed } from "../../../../prisma/seed.ts";

describe("Course modules", () => {
  let tokenA: string;
  const password = "password123";

  async function createEditor(prefix: string) {
    const unique = randomUUID().replaceAll("-", "");
    const usernamePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, "_");
    const credentials = {
      email: `${prefix}-${unique}@test.com`,
      username: `${usernamePrefix.slice(0, 17)}_${unique.slice(0, 12)}`,
      password,
      firstName: prefix,
      lastName: "Test",
    };
    const registered = await request(app).post("/api/auth/register").send(credentials);
    expect(registered.status).toBe(201);
    await assignRole(registered.body.user.id, "EDITOR");
    const loggedIn = await request(app).post("/api/auth/login").send({ email: credentials.email, password });
    expect(loggedIn.status).toBe(200);
    return { id: registered.body.user.id as string, token: loggedIn.body.accessToken as string };
  }

  async function createCourse(token: string) {
    const response = await request(app).post("/api/courses").set("Authorization", `Bearer ${token}`).send({ title: "Test course" });
    expect(response.status).toBe(201);
    return response.body.id as string;
  }

  async function createModule(token: string, courseId: string) {
    return request(app).post(`/api/courses/${courseId}/modules`).set("Authorization", `Bearer ${token}`).send({ title: "Greetings", description: "Basic greetings", order: 1 });
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
    const editor = await createEditor("course-module");
    tokenA = editor.token;
  });

  it("allows an editor to create a module", async () => {
    const courseId = await createCourse(tokenA);
    const response = await createModule(tokenA, courseId);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ title: "Greetings", courseId, order: 1 });
  });

  it("returns modules and a single module", async () => {
    const courseId = await createCourse(tokenA);
    const created = await createModule(tokenA, courseId);
    expect(created.status).toBe(201);
    const headers = { Authorization: `Bearer ${tokenA}` };
    const list = await request(app).get(`/api/courses/${courseId}/modules`).set(headers);
    expect(list.status).toBe(200);
    expect(list.body[0].id).toBe(created.body.id);
    const single = await request(app).get(`/api/course-modules/${created.body.id}`).set(headers);
    expect(single.status).toBe(200);
    expect(single.body.id).toBe(created.body.id);
  });

  it("rejects invalid module data", async () => {
    const courseId = await createCourse(tokenA);
    const response = await request(app).post(`/api/courses/${courseId}/modules`).set("Authorization", `Bearer ${tokenA}`).send({ title: "", order: -1 });
    expect(response.status).toBe(400);
    expect(response.body.message).toBe("Validation failed");
  });

  it("prevents another editor from editing the owner's module", async () => {
    const courseId = await createCourse(tokenA);
    const created = await createModule(tokenA, courseId);
    const editorB = await createEditor("course-module-other");
    const response = await request(app).patch(`/api/course-modules/${created.body.id}`).set("Authorization", `Bearer ${editorB.token}`).send({ title: "Changed" });
    expect(response.status).toBe(403);
    expect(response.body.message).toBe("You do not own this course");
  });

  it("returns 404 for a missing module", async () => {
    const response = await request(app).get(`/api/course-modules/${randomUUID()}`).set("Authorization", `Bearer ${tokenA}`);
    expect(response.status).toBe(404);
  });
});
