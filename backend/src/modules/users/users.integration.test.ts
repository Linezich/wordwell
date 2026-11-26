import "dotenv/config";

import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";

import app from "../../app.ts";
import { seed } from "../../prisma/seed.ts";
import { assignRole } from "../../tests/helpers/assign-test-role.ts";
import { cleanupDatabase } from "../../tests/helpers/cleanup.ts";

const password = "password123";

async function createAccount(prefix: string, role?: string) {
  const unique = randomUUID().replaceAll("-", "");
  const credentials = {
    email: prefix + "-" + unique + "@test.com",
    username: prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 10) + "_" + unique.slice(0, 10),
    password,
    firstName: "Test",
    lastName: prefix,
  };
  const registered = await request(app).post("/api/auth/register").send(credentials);
  expect(registered.status).toBe(201);
  if (role) await assignRole(registered.body.user.id, role);
  const loggedIn = await request(app).post("/api/auth/login").send({
    email: credentials.email,
    password,
  });
  expect(loggedIn.status).toBe(200);
  return {
    id: registered.body.user.id as string,
    token: loggedIn.body.accessToken as string,
    email: credentials.email,
  };
}

describe("User administration", () => {
  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
  });

  it("allows an authorized admin to search and page through safe user fields", async () => {
    const admin = await createAccount("users-admin", "ADMIN");
    const target = await createAccount("find-me");

    const response = await request(app)
      .get("/api/users")
      .query({ search: target.email, limit: 1, offset: 0 })
      .set("Authorization", "Bearer " + admin.token);

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0]).toMatchObject({
      id: target.id,
      email: target.email,
      status: "ACTIVE",
    });
    expect(response.body.items[0]).not.toHaveProperty("passwordHash");
    expect(response.body.pagination).toMatchObject({
      limit: 1,
      offset: 0,
      total: 1,
      hasMore: false,
    });
  });

  it("denies user listing and status changes without admin permissions", async () => {
    const student = await createAccount("users-student");
    const target = await createAccount("users-target");

    const list = await request(app)
      .get("/api/users")
      .set("Authorization", "Bearer " + student.token);
    expect(list.status).toBe(403);

    const suspend = await request(app)
      .patch("/api/users/" + target.id + "/status")
      .set("Authorization", "Bearer " + student.token)
      .send({ status: "SUSPENDED" });
    expect(suspend.status).toBe(403);
  });

  it("rejects self-suspension and invalid status input", async () => {
    const admin = await createAccount("users-self-admin", "ADMIN");

    const selfSuspend = await request(app)
      .patch("/api/users/" + admin.id + "/status")
      .set("Authorization", "Bearer " + admin.token)
      .send({ status: "SUSPENDED" });
    expect(selfSuspend.status).toBe(400);

    const invalid = await request(app)
      .patch("/api/users/" + randomUUID() + "/status")
      .set("Authorization", "Bearer " + admin.token)
      .send({ status: "DELETED" });
    expect(invalid.status).toBe(400);
  });

  it("suspends a user and prevents that user from logging in", async () => {
    const admin = await createAccount("users-suspender", "ADMIN");
    const target = await createAccount("users-suspended");

    const response = await request(app)
      .patch("/api/users/" + target.id + "/status")
      .set("Authorization", "Bearer " + admin.token)
      .send({ status: "SUSPENDED" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: target.id, status: "SUSPENDED" });

    const login = await request(app).post("/api/auth/login").send({
      email: target.email,
      password,
    });
    expect(login.status).toBe(401);
  });
});
