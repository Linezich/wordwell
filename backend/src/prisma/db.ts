import postgres from "@prisma/orm-postgres/runtime";

import "temporal-polyfill/global";

import service from "../../service.ts";
import type { Contract } from "./contract.d.ts";
import contractJson from "./contract.json" with { type: "json" };
import { getTestDatabaseUrl } from "./test-database.ts";

function loadComposerDatabase() {
  try {
    return service.load().database.client;
  } catch {
    return undefined;
  }
}

export const testDatabaseUrl = process.env.NODE_ENV === "test"
  ? getTestDatabaseUrl()
  : undefined;

// Test runs bypass Composer and require an explicit, validated test database.
// In particular, they never inherit Composer's database or DATABASE_URL.
export const db = testDatabaseUrl
  ? postgres<Contract>({ contractJson, url: testDatabaseUrl })
  : loadComposerDatabase() ?? (process.env.DATABASE_URL
    ? postgres<Contract>({ contractJson, url: process.env.DATABASE_URL })
    : postgres<Contract>({ contractJson }));

let connection: Promise<void> | undefined;

export function connectDatabase(): Promise<void> {
  connection ??= db.connect().then(() => undefined).catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
  return connection;
}
