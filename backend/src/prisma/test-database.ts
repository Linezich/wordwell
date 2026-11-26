type Environment = {
  NODE_ENV?: string;
  TEST_DATABASE_URL?: string;
  DATABASE_URL?: string;
};

type DatabaseTarget = {
  host: string;
  port: string;
  database: string;
};

function parsePostgresTarget(value: string, variableName: string): DatabaseTarget {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${variableName} must be a valid PostgreSQL connection URL.`);
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(`${variableName} must use the PostgreSQL protocol.`);
  }

  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  if (!parsed.hostname || !database || database.includes("/")) {
    throw new Error(`${variableName} must include a PostgreSQL host and database name.`);
  }

  return {
    host: parsed.hostname.toLocaleLowerCase(),
    port: parsed.port || "5432",
    database: database.toLocaleLowerCase(),
  };
}

function sameDatabase(left: DatabaseTarget, right: DatabaseTarget) {
  return left.host === right.host && left.port === right.port && left.database === right.database;
}

/**
 * Resolve an explicitly configured, separate test database. Never fall back to
 * DATABASE_URL: test suites truncate data as part of their cleanup workflow.
 */
export function getTestDatabaseUrl(env: Environment = process.env): string {
  if (env.NODE_ENV !== "test") {
    throw new Error("The test database may only be used when NODE_ENV=test.");
  }

  const testUrl = env.TEST_DATABASE_URL?.trim();
  if (!testUrl) {
    throw new Error(
      "TEST_DATABASE_URL is required when NODE_ENV=test. Set it to a dedicated PostgreSQL database ending in _test; tests never fall back to DATABASE_URL.",
    );
  }

  const testTarget = parsePostgresTarget(testUrl, "TEST_DATABASE_URL");
  if (!testTarget.database.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a dedicated database whose name ends in _test.");
  }

  const normalUrl = env.DATABASE_URL?.trim();
  if (normalUrl) {
    const normalTarget = parsePostgresTarget(normalUrl, "DATABASE_URL");
    if (sameDatabase(testTarget, normalTarget)) {
      throw new Error("TEST_DATABASE_URL must be a different database from DATABASE_URL.");
    }
  }

  return testUrl;
}
