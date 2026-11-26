import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Integration suites share one guarded PostgreSQL test database and each
    // suite cleans and reseeds it. Run files serially so TRUNCATE operations
    // cannot contend with another suite's transaction.
    fileParallelism: false,
    // First setup in a suite can pay for a cold database connection and seed.
    hookTimeout: 30_000,
  },
});
