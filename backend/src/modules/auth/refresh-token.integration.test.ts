import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../app.ts";
import { db } from "../../prisma/db.ts";
import { seed } from "../../prisma/seed.ts";
import { cleanupDatabase } from "../../tests/helpers/cleanup.ts";

function authCookieHeader(response: { headers: { "set-cookie"?: string[] | string } }) {
  const setCookies = response.headers["set-cookie"];
  const values = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  return values.map((cookie) => cookie.split(";", 1)[0]).join("; ");
}

function cookieValue(header: string, name: string) {
  return header.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("Refresh token reuse detection", () => {
  const password = "password123";
  let credentials: { email: string; username: string; password: string };

  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
    const unique = randomUUID().replaceAll("-", "");
    credentials = {
      email: `refresh-${unique}@test.com`,
      username: `refresh_${unique.slice(0, 16)}`,
      password,
    };
    const registered = await request(app).post("/api/auth/register").send(credentials);
    expect(registered.status).toBe(201);
  });

  it("rejects a reused rotated token and revokes all replacement sessions", async () => {
    const login = await request(app).post("/api/auth/login")
      .send({ email: credentials.email, password });
    expect(login.status).toBe(200);
    expect(login.body.refreshToken).toBeUndefined();
    const originalCookie = authCookieHeader(login);

    const missingCsrf = await request(app).post("/api/auth/refresh")
      .set("Cookie", originalCookie)
      .send({});
    expect(missingCsrf.status).toBe(403);

    const firstRotation = await request(app).post("/api/auth/refresh")
      .set("Cookie", originalCookie)
      .set("X-CSRF-Token", cookieValue(originalCookie, "wordwell_csrf"))
      .send({});
    expect(firstRotation.status).toBe(200);
    expect(firstRotation.body.refreshToken).toBeUndefined();
    const firstReplacementCookie = authCookieHeader(firstRotation);

    const secondRotation = await request(app).post("/api/auth/refresh")
      .set("Cookie", firstReplacementCookie)
      .set("X-CSRF-Token", cookieValue(firstReplacementCookie, "wordwell_csrf"))
      .send({});
    expect(secondRotation.status).toBe(200);
    const latestReplacementCookie = authCookieHeader(secondRotation);

    const reused = await request(app).post("/api/auth/refresh")
      .set("Cookie", originalCookie)
      .set("X-CSRF-Token", cookieValue(originalCookie, "wordwell_csrf"))
      .send({});
    expect(reused.status).toBe(401);

    const latestAfterReuse = await request(app).post("/api/auth/refresh")
      .set("Cookie", latestReplacementCookie)
      .set("X-CSRF-Token", cookieValue(latestReplacementCookie, "wordwell_csrf"))
      .send({});
    expect(latestAfterReuse.status).toBe(401);
  });

  it("preserves the replacement when both requests read the old token before rotation commits", async () => {
    const login = await request(app).post("/api/auth/login")
      .send({ email: credentials.email, password });
    expect(login.status).toBe(200);
    const originalCookie = authCookieHeader(login);
    const csrfToken = cookieValue(originalCookie, "wordwell_csrf");

    const user = await db.orm.public.User.where({ email: credentials.email }).first();
    expect(user).not.toBeNull();

    // Hold the user row lock. Each request reads the old refresh-token row
    // before opening its transaction, then waits on this lock before consuming
    // the token. pg_stat_activity confirms both requests reached that wait.
    const lockReady = deferred();
    const releaseLock = deferred();
    const heldUserLock = db.transaction(async (tx) => {
      await tx.orm.public.User.where({ id: user!.id }).update({ status: "ACTIVE" });
      lockReady.resolve();
      await releaseLock.promise;
    });
    await lockReady.promise;

    const refresh = async () => await request(app).post("/api/auth/refresh")
        .set("Cookie", originalCookie)
        .set("X-CSRF-Token", csrfToken)
        .send({});
    const requests = [refresh(), refresh()];

    try {
      // Keep rotation blocked while both HTTP requests enter the service and
      // read the still-active refresh-token row. Do not rely on pg_stat_activity
      // visibility, which can vary with the configured PostgreSQL role.
      await new Promise((resolve) => setTimeout(resolve, 300));
    } finally {
      releaseLock.resolve();
    }

    await heldUserLock;
    const [first, second] = await Promise.all(requests);
    const winners = [first, second].filter((response) => response.status === 200);
    const losers = [first, second].filter((response) => response.status !== 200);

    expect(winners).toHaveLength(1);
    expect(losers.map((response) => response.status)).toEqual([401]);

    const winningCookie = authCookieHeader(winners[0]!);
    const afterRace = await request(app).post("/api/auth/refresh")
      .set("Cookie", winningCookie)
      .set("X-CSRF-Token", cookieValue(winningCookie, "wordwell_csrf"))
      .send({});
    expect(afterRace.status).toBe(200);
  }, 25_000);

  it("revokes the replacement when the old cookie is presented only after rotation commits", async () => {
    const login = await request(app).post("/api/auth/login")
      .send({ email: credentials.email, password });
    expect(login.status).toBe(200);
    const originalCookie = authCookieHeader(login);

    const rotation = await request(app).post("/api/auth/refresh")
      .set("Cookie", originalCookie)
      .set("X-CSRF-Token", cookieValue(originalCookie, "wordwell_csrf"))
      .send({});
    expect(rotation.status).toBe(200);
    const winningCookie = authCookieHeader(rotation);

    const lateReplay = await request(app).post("/api/auth/refresh")
      .set("Cookie", originalCookie)
      .set("X-CSRF-Token", cookieValue(originalCookie, "wordwell_csrf"))
      .send({});
    expect(lateReplay.status).toBe(401);

    const winnerAfterReplay = await request(app).post("/api/auth/refresh")
      .set("Cookie", winningCookie)
      .set("X-CSRF-Token", cookieValue(winningCookie, "wordwell_csrf"))
      .send({});
    expect(winnerAfterReplay.status).toBe(401);
  });
});
