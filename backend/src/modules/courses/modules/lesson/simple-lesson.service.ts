import { createHash } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { AppError } from "../../../../errors/app-error.ts";
import { db } from "../../../../prisma/db.ts";
import { assertCoursePermissionMutationAccess } from "../../course-access.service.ts";
import { isSimpleLessonQuiz, isSupersededLessonQuiz } from "./simple-lesson.utils.ts";
import type { SimpleLessonInput } from "./simple-lesson.validation.ts";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function courseIdForLesson(id: string) {
  const lesson = await db.orm.public.Lesson.where({ id }).first();
  if (!lesson) throw new AppError(404, "Lesson not found");
  const module = await db.orm.public.CourseModule.where({ id: lesson.moduleId }).first();
  if (!module) throw new AppError(404, "Course module not found");
  return module.courseId;
}

async function readDocument(tx: Transaction, lessonId: string) {
  const lesson = await tx.orm.public.Lesson.where({ id: lessonId }).first();
  if (!lesson) throw new AppError(404, "Lesson not found");
  const blocks = await tx.orm.public.LessonBlock.where({ lessonId }).orderBy((block) => block.order.asc()).all();
  const exercises = await tx.orm.public.Exercise.where({ lessonId }).all();
  const quiz = exercises.find((exercise) => isSimpleLessonQuiz(exercise.data) && !isSupersededLessonQuiz(exercise.data));
  const rows = quiz ? await tx.orm.public.ExerciseQuestion.where({ exerciseId: quiz.id }).orderBy((question) => question.order.asc()).all() : [];
  const questions = rows.map((row) => {
    const config = row.answerConfig as { options?: string[] };
    const options = config.options ?? [];
    const answer = row.correctAnswer as { value?: string };
    return { prompt: row.prompt, options, correctIndex: options.indexOf(answer.value ?? "") };
  });
  const imageBlock = blocks.find((block) => block.type === "IMAGE");
  let imageUrl = "";
  let imageAlt = "";
  if (imageBlock) {
    try {
      const value = JSON.parse(imageBlock.content) as { url?: unknown; alt?: unknown };
      if (typeof value.url === "string") imageUrl = value.url;
      if (typeof value.alt === "string") imageAlt = value.alt;
    } catch { imageUrl = imageBlock.content; }
  }
  const document = {
    text: blocks.filter((block) => block.type === "TEXT").map((block) => block.content).join("\n\n"),
    imageUrl,
    imageAlt,
    rules: blocks.filter((block) => block.type === "RULE").map((block) => block.content),
    questions,
    status: lesson.status,
    extraBlocks: blocks.filter((block) => !["TEXT", "RULE", "IMAGE"].includes(block.type)).length,
    revision: createHash("sha256").update(JSON.stringify({ blocks, questions, quizId: quiz?.id, status: lesson.status })).digest("hex"),
  };
  return { document, lesson, blocks, quiz };
}

export async function getSimpleLesson(lessonId: string, userId: string) {
  const courseId = await courseIdForLesson(lessonId);
  return db.transaction(async (tx) => {
    // The course lock also serializes the existing block/exercise mutation routes.
    await assertCoursePermissionMutationAccess(tx, courseId, userId, "lesson.edit", ["OWNER", "EDITOR"]);
    return (await readDocument(tx, lessonId)).document;
  });
}

export async function saveSimpleLesson(lessonId: string, input: SimpleLessonInput, userId: string) {
  const courseId = await courseIdForLesson(lessonId);
  return db.transaction(async (tx) => {
    await assertCoursePermissionMutationAccess(tx, courseId, userId, "lesson.edit", ["OWNER", "EDITOR"]);
    const current = await readDocument(tx, lessonId);
    if (input.baseRevision !== current.document.revision) throw new AppError(409, "This lesson changed elsewhere. Reload the saved version before editing again.");
    const published = input.publish || current.lesson.status === "PUBLISHED";
    if (published) {
      if (!input.text) throw new AppError(400, "Write the lesson text before publishing.");
      await assertCoursePermissionMutationAccess(tx, courseId, userId, "lesson.publish", ["OWNER", "EDITOR"]);
    }
    const changedQuestions = JSON.stringify(input.questions) !== JSON.stringify(current.document.questions);
    if (changedQuestions) {
      await assertCoursePermissionMutationAccess(tx, courseId, userId, "exercise.edit", ["OWNER", "EDITOR"]);
      if (input.questions.length) await assertCoursePermissionMutationAccess(tx, courseId, userId, "exercise.create", ["OWNER", "EDITOR"]);
    }
    if (published && input.questions.length) await assertCoursePermissionMutationAccess(tx, courseId, userId, "exercise.publish", ["OWNER", "EDITOR"]);

    // Rebuild block positions inside one transaction, retaining older media blocks.
    const blocks = [
      ...(input.text ? [{ type: "TEXT", content: input.text }] : []),
      ...input.rules.map((content) => ({ type: "RULE", content })),
      ...current.blocks.filter((block) => !["TEXT", "RULE", "IMAGE"].includes(block.type)).map(({ type, content }) => ({ type, content })),
      ...(input.imageUrl ? [{ type: "IMAGE", content: JSON.stringify({ url: input.imageUrl, alt: input.imageAlt }) }] : []),
      ...current.blocks.filter((block) => block.type === "IMAGE").slice(1).map(({ type, content }) => ({ type, content })),
    ];
    await tx.orm.public.LessonBlock.where({ lessonId }).delete();
    for (const [order, block] of blocks.entries()) await tx.orm.public.LessonBlock.create({ lessonId, ...block, order });

    if (changedQuestions) {
      if (current.quiz) {
        await tx.orm.public.Exercise.where({ id: current.quiz.id }).update({ data: { simpleLessonQuiz: true, superseded: true } });
        // Retain the exercise and its answer keys for attempts already in progress.
        await tx.orm.public.LessonExercise.where({ lessonId, exerciseId: current.quiz.id }).delete();
      }
      if (input.questions.length) {
        const type = await tx.orm.public.ExerciseType.where({ code: "MULTIPLE_CHOICE" }).first();
        if (!type) throw new AppError(400, "Multiple choice exercise type is not configured. Run the seed first.");
        const assignments = await tx.orm.public.LessonExercise.where({ lessonId }).all();
        const order = assignments.length ? Math.max(...assignments.map((item) => item.order)) + 1 : 0;
        const quiz = await tx.orm.public.Exercise.create({ lessonId, title: "Check your understanding", type: "MULTIPLE_CHOICE", typeId: type.id, difficulty: "BEGINNER", status: published ? "PUBLISHED" : "DRAFT", order, data: { simpleLessonQuiz: true, superseded: false } });
        await tx.orm.public.LessonExercise.create({ lessonId, exerciseId: quiz.id, order });
        for (const [order, question] of input.questions.entries()) await tx.orm.public.ExerciseQuestion.create({ exerciseId: quiz.id, prompt: question.prompt, questionType: "MULTIPLE_CHOICE", answerConfig: { options: question.options }, correctAnswer: { value: question.options[question.correctIndex]! }, order });
      }
    } else if (published && current.quiz) {
      await tx.orm.public.Exercise.where({ id: current.quiz.id }).update({ status: "PUBLISHED" });
    }
    await tx.orm.public.Lesson.where({ id: lessonId }).update({ status: published ? "PUBLISHED" : current.lesson.status, updatedAt: Temporal.Now.instant() });
    return (await readDocument(tx, lessonId)).document;
  });
}
