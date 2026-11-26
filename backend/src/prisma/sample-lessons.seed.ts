import { createHash } from "node:crypto";
import { connectDatabase, db } from "./db.ts";
import { lockActiveUser } from "../modules/courses/course-access.service.ts";
import { userHasPermission } from "../middleware/require-permission.ts";
import { sampleLessonChapters } from "./sample-lessons.data.ts";

function seedId(key: string) {
  const hex = createHash("sha256").update(`english-learning:sample-lessons:v1:${key}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Creates the whole sample course once. A rerun never overwrites an edited course. */
export async function seedSampleLessons(ownerEmail: string) {
  await connectDatabase();
  const owner = await db.orm.public.User.where({ email: ownerEmail.trim().toLowerCase() }).first();
  if (!owner || owner.status !== "ACTIVE") throw new Error("Choose an existing active account with SEED_LESSON_OWNER_EMAIL. No account or password is created by this seed.");
  for (const permission of ["course.create", "course.module.create", "lesson.edit"]) {
    if (!(await userHasPermission(owner.id, permission))) throw new Error(`The chosen owner needs ${permission}. Use an existing editor or admin account.`);
  }
  const courseId = seedId(`${owner.id}:course`);
  return db.transaction(async (tx) => {
    // Serialize repeat runs for this owner, including concurrent seed invocations.
    await lockActiveUser(tx, owner.id);
    const existing = await tx.orm.public.Course.where({ id: courseId }).first();
    if (existing) return { created: false, courseId, title: existing.title, chapters: 0, lessons: 0, questions: 0 };
    const type = await tx.orm.public.ExerciseType.upsert({ create: { code: "MULTIPLE_CHOICE", name: "Multiple choice" }, update: {}, conflictOn: { code: "MULTIPLE_CHOICE" } });
    await tx.orm.public.Course.create({ id: courseId, title: "Everyday English: foundations", description: "A short A1 course with real explanations, useful rules, and optional questions. Start with introductions, name everyday objects, and talk about your routine.", level: "A1", status: "PUBLISHED", visibility: "PUBLIC", createdById: owner.id });
    await tx.orm.public.CourseMember.create({ courseId, userId: owner.id, role: "OWNER" });
    await tx.orm.public.CourseAccessRule.create({ courseId, type: "FREE" });
    let lessonCount = 0;
    let questionCount = 0;
    for (const [chapterIndex, chapter] of sampleLessonChapters.entries()) {
      const moduleId = seedId(`${owner.id}:chapter:${chapter.key}`);
      await tx.orm.public.CourseModule.create({ id: moduleId, courseId, title: chapter.title, description: chapter.description, order: chapterIndex + 1, status: "PUBLISHED" });
      for (const [lessonIndex, lesson] of chapter.lessons.entries()) {
        const lessonId = seedId(`${owner.id}:lesson:${lesson.key}`);
        await tx.orm.public.Lesson.create({ id: lessonId, moduleId, title: lesson.title, description: lesson.description, order: lessonIndex + 1, status: "PUBLISHED" });
        await tx.orm.public.LessonBlock.create({ lessonId, type: "TEXT", content: lesson.text, order: 0 });
        for (const [index, content] of lesson.rules.entries()) await tx.orm.public.LessonBlock.create({ lessonId, type: "RULE", content, order: index + 1 });
        if (lesson.questions.length) {
          const exercise = await tx.orm.public.Exercise.create({ lessonId, type: "MULTIPLE_CHOICE", typeId: type.id, title: "Check your understanding", data: { simpleLessonQuiz: true, superseded: false }, status: "PUBLISHED", difficulty: "BEGINNER", order: 0 });
          await tx.orm.public.LessonExercise.create({ lessonId, exerciseId: exercise.id, order: 0 });
          for (const [order, question] of lesson.questions.entries()) await tx.orm.public.ExerciseQuestion.create({ exerciseId: exercise.id, prompt: question.prompt, questionType: "MULTIPLE_CHOICE", answerConfig: { options: [...question.options] }, correctAnswer: { value: question.options[question.correctIndex] }, order });
          questionCount += lesson.questions.length;
        }
        lessonCount += 1;
      }
    }
    return { created: true, courseId, title: "Everyday English: foundations", chapters: sampleLessonChapters.length, lessons: lessonCount, questions: questionCount };
  });
}
