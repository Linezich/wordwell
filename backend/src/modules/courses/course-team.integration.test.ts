import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../app.ts";
import { seed } from "../../prisma/seed.ts";
import { assignRole } from "../../tests/helpers/assign-test-role.ts";
import { cleanupDatabase } from "../../tests/helpers/cleanup.ts";

describe("Course teams and requests", () => {
  const password = "password123";
  let owner: { id: string; token: string };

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
    const id = registered.body.user.id as string;
    await assignRole(id, "EDITOR");
    const loggedIn = await request(app).post("/api/auth/login").send({ email: credentials.email, password });
    expect(loggedIn.status).toBe(200);
    return { id, token: loggedIn.body.accessToken as string };
  }

  async function createCourse(token: string) {
    const response = await request(app).post("/api/courses").set("Authorization", `Bearer ${token}`).send({ title: "Collaboration course" });
    expect(response.status).toBe(201);
    return response.body.id as string;
  }

  async function addEditor(courseId: string, editor: { id: string }, token = owner.token) {
    return request(app).post(`/api/courses/${courseId}/members`).set("Authorization", `Bearer ${token}`).send({ userId: editor.id, role: "EDITOR" });
  }

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
    owner = await createEditor("team-owner");
  });

  it("lets the owner add an editor", async () => {
    const courseId = await createCourse(owner.token);
    const editor = await createEditor("team-editor");
    const response = await addEditor(courseId, editor);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ courseId, userId: editor.id, role: "EDITOR" });
  });

  it("prevents editors from managing members", async () => {
    const courseId = await createCourse(owner.token);
    const editor = await createEditor("team-editor");
    expect((await addEditor(courseId, editor)).status).toBe(201);
    const target = await createEditor("team-target");
    const response = await addEditor(courseId, target, editor.token);
    expect(response.status).toBe(403);
  });

  it("lets a course editor create course content", async () => {
    const courseId = await createCourse(owner.token);
    const editor = await createEditor("team-editor");
    expect((await addEditor(courseId, editor)).status).toBe(201);
    const response = await request(app).post(`/api/courses/${courseId}/modules`).set("Authorization", `Bearer ${editor.token}`).send({ title: "Editor module", order: 1 });
    expect(response.status).toBe(201);
  });

  it("denies an unrelated editor access to course content", async () => {
    const courseId = await createCourse(owner.token);
    const editor = await createEditor("team-unrelated");
    const response = await request(app).post(`/api/courses/${courseId}/modules`).set("Authorization", `Bearer ${editor.token}`).send({ title: "Blocked module", order: 1 });
    expect(response.status).toBe(403);
  });

  it("allows an owner to transfer course ownership", async () => {
    const courseId = await createCourse(owner.token);
    const editor = await createEditor("team-new-owner");
    expect((await addEditor(courseId, editor)).status).toBe(201);
    const response = await request(app).patch(`/api/courses/${courseId}/owner`).set("Authorization", `Bearer ${owner.token}`).send({ userId: editor.id });
    expect(response.status).toBe(200);
    expect(response.body.role).toBe("OWNER");
  });

  it("creates a request and lets the owner approve it", async () => {
    const courseId = await createCourse(owner.token);
    const requester = await createEditor("team-requester");
    const created = await request(app).post(`/api/courses/${courseId}/requests`).set("Authorization", `Bearer ${requester.token}`).send({ requestedRole: "EDITOR" });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe("PENDING");
    const approved = await request(app).patch(`/api/course-requests/${created.body.id}`).set("Authorization", `Bearer ${owner.token}`).send({ status: "APPROVED" });
    expect(approved.status).toBe(200);
    const access = await request(app).get(`/api/courses/${courseId}`).set("Authorization", `Bearer ${requester.token}`);
    expect(access.status).toBe(200);
  });

  it("denies access after the owner rejects a request", async () => {
    const courseId = await createCourse(owner.token);
    const requester = await createEditor("team-rejected");
    const created = await request(app).post(`/api/courses/${courseId}/requests`).set("Authorization", `Bearer ${requester.token}`).send({ requestedRole: "REVIEWER" });
    expect(created.status).toBe(201);
    const rejected = await request(app).patch(`/api/course-requests/${created.body.id}`).set("Authorization", `Bearer ${owner.token}`).send({ status: "REJECTED" });
    expect(rejected.status).toBe(200);
    const access = await request(app).get(`/api/courses/${courseId}`).set("Authorization", `Bearer ${requester.token}`);
    expect(access.status).toBe(403);
  });

  it("lets an owner publish a draft course", async () => {
    const courseId = await createCourse(owner.token);
    const response = await request(app).post(`/api/courses/${courseId}/publish`).set("Authorization", `Bearer ${owner.token}`);
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("PUBLISHED");
  });
});
