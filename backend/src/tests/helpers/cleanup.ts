import { db, testDatabaseUrl as configuredTestDatabaseUrl } from "../../prisma/db";
import { getTestDatabaseUrl } from "../../prisma/test-database.ts";

export async function cleanupDatabase() {
  // Validate the target before issuing the destructive TRUNCATE statement.
  const requestedTestDatabaseUrl = getTestDatabaseUrl();
  if (requestedTestDatabaseUrl !== configuredTestDatabaseUrl) {
    throw new Error("TEST_DATABASE_URL changed after the test database client was initialized; refusing cleanup.");
  }

  await db.raw.sql`
    TRUNCATE TABLE
      "UserWord",
      "UserWordReviewState",
      "PracticeEventReviewApplication",
      "PracticeEvent",
      "WordCategory",
      "Definition",
      "Translation",
      "ExampleSentence",
      "WordMedia",
      "Word",
      "Language",
      "UserRole",
      "RefreshToken",
      "User"
    CASCADE;
  `;
}
