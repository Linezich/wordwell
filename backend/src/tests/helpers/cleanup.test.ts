import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rawSql, configuredTestDatabaseUrl } = vi.hoisted(() => ({
  rawSql: vi.fn().mockResolvedValue(undefined),
  configuredTestDatabaseUrl: "postgresql://app:secret@localhost:5432/english_learning_test",
}));

vi.mock("../../prisma/db", () => ({
  db: { raw: { sql: rawSql } },
  testDatabaseUrl: configuredTestDatabaseUrl,
}));

import { cleanupDatabase } from "./cleanup.ts";

const normalDatabaseUrl = "postgresql://app:secret@localhost:5432/english_learning";
const testDatabaseUrl = "postgresql://app:secret@localhost:5432/english_learning_test";

describe("cleanupDatabase safety", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DATABASE_URL", normalDatabaseUrl);
    vi.stubEnv("TEST_DATABASE_URL", testDatabaseUrl);
    rawSql.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuses to fall back to DATABASE_URL when the test URL is missing", async () => {
    vi.stubEnv("TEST_DATABASE_URL", "");

    await expect(cleanupDatabase()).rejects.toThrow(/TEST_DATABASE_URL is required/);
    expect(rawSql).not.toHaveBeenCalled();
  });

  it("rejects a target that does not have the dedicated _test suffix", async () => {
    vi.stubEnv("TEST_DATABASE_URL", "postgresql://app:secret@localhost:5432/english_learning");

    await expect(cleanupDatabase()).rejects.toThrow(/must target a dedicated database whose name ends in _test/);
    expect(rawSql).not.toHaveBeenCalled();
  });

  it("rejects the same host and database as DATABASE_URL even if its name ends in _test", async () => {
    const sameUrl = "postgresql://app:secret@localhost:5432/english_learning_test";
    vi.stubEnv("DATABASE_URL", sameUrl);
    vi.stubEnv("TEST_DATABASE_URL", sameUrl);

    await expect(cleanupDatabase()).rejects.toThrow(/must be a different database from DATABASE_URL/);
    expect(rawSql).not.toHaveBeenCalled();
  });

  it("refuses cleanup outside test mode", async () => {
    vi.stubEnv("NODE_ENV", "development");

    await expect(cleanupDatabase()).rejects.toThrow(/only be used when NODE_ENV=test/);
    expect(rawSql).not.toHaveBeenCalled();
  });

  it("refuses cleanup if the test URL changes after the database client was initialized", async () => {
    vi.stubEnv("TEST_DATABASE_URL", "postgresql://app:secret@localhost:5432/another_test");

    await expect(cleanupDatabase()).rejects.toThrow(/changed after the test database client was initialized/);
    expect(rawSql).not.toHaveBeenCalled();
  });

  it("runs cleanup only when an explicit separate _test database is configured", async () => {
    await cleanupDatabase();

    expect(rawSql).toHaveBeenCalledOnce();
  });
});
