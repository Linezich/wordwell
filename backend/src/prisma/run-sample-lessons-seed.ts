import { db } from "./db.ts";
import { seedSampleLessons } from "./sample-lessons.seed.ts";

if (process.env.NODE_ENV === "test") throw new Error("Sample lesson seed cannot run with NODE_ENV=test");
if (process.env.SEED_SAMPLE_LESSONS !== "yes") throw new Error("Set SEED_SAMPLE_LESSONS=yes to confirm adding the published sample course");
const ownerEmail = process.env.SEED_LESSON_OWNER_EMAIL;
if (!ownerEmail) throw new Error("Set SEED_LESSON_OWNER_EMAIL to the existing editor/admin who should own the sample course");

try {
  const result = await seedSampleLessons(ownerEmail);
  console.log(result.created ? `Sample lessons created: ${result.title}; ${result.chapters} chapters, ${result.lessons} lessons, ${result.questions} questions.` : `Sample course already exists: ${result.title}. Existing content was left unchanged.`);
  console.log("Open Course studio to manage it, or Lessons to read it. Other learners can enroll for free.");
} finally {
  await db.close();
}
