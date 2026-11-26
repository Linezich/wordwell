import { isSimpleLessonQuiz, isSupersededLessonQuiz } from "./simple-lesson.utils.ts";
import { AppError } from "../../../../errors/app-error.ts";
import { db } from "../../../../prisma/db.ts";
import { assertCanViewCourse, assertCourseMutationAccess, assertCoursePermissionMutationAccess, canViewCourse, getLessonForViewer } from "../../course-access.service.ts";
import type { CreateLessonInput, UpdateLessonInput } from "./lesson.validation.ts";

async function getLessonOrThrow(id: string) {
  const lesson = await db.orm.public.Lesson.where({ id }).first();
  if (!lesson) throw new AppError(404, "Lesson not found");
  return lesson;
}

async function getModuleOrThrow(id: string) {
  const module = await db.orm.public.CourseModule.where({ id }).first();
  if (!module) throw new AppError(404, "Course module not found");
  return module;
}

export async function createLesson(moduleId: string, data: CreateLessonInput, userId: string) {
  const module = await getModuleOrThrow(moduleId);
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, module.courseId, userId, ["OWNER", "EDITOR"]);
    if (await tx.orm.public.Lesson.where({ moduleId, order: data.order }).first()) throw new AppError(409, "A lesson already uses this position. Refresh the outline and try again.");
    return tx.orm.public.Lesson.create({ ...data, moduleId, status: "DRAFT" });
  });
}

export async function getLessons(moduleId: string, userId: string) {
  const module = await getModuleOrThrow(moduleId);
  await assertCanViewCourse(module.courseId, userId);
  if (!(await canViewCourse(module.courseId, userId))) {
    if (module.status !== "PUBLISHED") throw new AppError(404, "Course module not found");
    return db.orm.public.Lesson.where({ moduleId, status: "PUBLISHED" })
      .orderBy((lesson) => lesson.order.asc()).all();
  }
  return db.orm.public.Lesson.where({ moduleId }).orderBy((lesson) => lesson.order.asc()).all();
}

export async function getLesson(id: string, userId: string) {
  return (await getLessonForViewer(id, userId)).lesson;
}

export async function updateLesson(id: string, data: UpdateLessonInput, userId: string) {
  const lesson = await getLessonOrThrow(id);
  const module = await getModuleOrThrow(lesson.moduleId);
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, module.courseId, userId, ["OWNER", "EDITOR"]);
    if (data.order !== undefined) { const conflict = await tx.orm.public.Lesson.where({ moduleId: lesson.moduleId, order: data.order }).first(); if (conflict && conflict.id !== id) throw new AppError(409, "A lesson already uses this position. Use Move up or Move down to reorder lessons."); }
    return tx.orm.public.Lesson.where({ id }).update(data);
  });
}

export async function publishLesson(id: string, userId: string) {
  const lesson = await getLessonOrThrow(id);
  const module = await getModuleOrThrow(lesson.moduleId);
  return db.transaction(async (tx) => {
    await assertCoursePermissionMutationAccess(tx, module.courseId, userId, "lesson.publish", ["OWNER", "EDITOR"]);
    const quizzes = await tx.orm.public.Exercise.where({ lessonId: id }).all();
    for (const quiz of quizzes.filter((item) => isSimpleLessonQuiz(item.data) && !isSupersededLessonQuiz(item.data))) {
      await assertCoursePermissionMutationAccess(tx, module.courseId, userId, "exercise.publish", ["OWNER", "EDITOR"]);
      await tx.orm.public.Exercise.where({ id: quiz.id }).update({ status: "PUBLISHED" });
    }
    return tx.orm.public.Lesson.where({ id }).update({ status: "PUBLISHED" });
  });
}

export async function deleteLesson(id: string, userId: string) {
  const lesson = await getLessonOrThrow(id);
  const module = await getModuleOrThrow(lesson.moduleId);
  await db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, module.courseId, userId, ["OWNER"]);
    if (await tx.orm.public.ExerciseAttempt.where({ lessonId: id }).first()) {
      throw new AppError(409, "Lesson has learner attempts and cannot be deleted");
    }
    const legacyExercises = await tx.orm.public.Exercise.where({ lessonId: id }).all();
    const assignments = await tx.orm.public.LessonExercise.where({ lessonId: id }).all();
    const exerciseIds = new Set([
      ...legacyExercises.map((exercise) => exercise.id),
      ...assignments.map((assignment) => assignment.exerciseId),
    ]);
    await tx.orm.public.LessonProgress.where({ lessonId: id }).delete();
    await tx.orm.public.LessonWord.where({ lessonId: id }).delete();
    await tx.orm.public.LessonContent.where({ lessonId: id }).delete();
    await tx.orm.public.LessonMedia.where({ lessonId: id }).delete();
    await tx.orm.public.LessonBlock.where({ lessonId: id }).delete();
    await tx.orm.public.LessonExercise.where({ lessonId: id }).delete();
    for (const exerciseId of exerciseIds) {
      const remainingAssignment = await tx.orm.public.LessonExercise.where({ exerciseId }).first();
      const attempts = await tx.orm.public.ExerciseAttempt.where({ exerciseId }).first();
      if (remainingAssignment || attempts) {
        await tx.orm.public.Exercise.where({ id: exerciseId, lessonId: id }).update({ lessonId: null });
        continue;
      }
      await tx.orm.public.ExerciseQuestion.where({ exerciseId }).delete();
      await tx.orm.public.Exercise.where({ id: exerciseId }).delete();
    }
    await tx.orm.public.Lesson.where({ id }).delete();
  });
  return { success: true };
}
