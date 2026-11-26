import { db } from "./db.ts";
import { seedSampleVocabulary } from "./sample-vocabulary.seed.ts";

if (process.env.NODE_ENV === "test") {
  throw new Error("Sample vocabulary seed cannot run with NODE_ENV=test");
}
if (process.env.SEED_SAMPLE_VOCABULARY !== "yes") {
  throw new Error("Set SEED_SAMPLE_VOCABULARY=yes to confirm adding demo vocabulary");
}

try {
  const result = await seedSampleVocabulary();
  console.log(`Sample vocabulary seed complete: ${result.created} created, ${result.skipped} already present`);
} finally {
  await db.close();
}
