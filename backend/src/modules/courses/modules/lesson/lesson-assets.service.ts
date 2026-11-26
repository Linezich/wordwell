import { AppError } from "../../../../errors/app-error.ts";
import { db } from "../../../../prisma/db.ts";
import { assertCourseMutationAccess, canViewCourse, getLessonForViewer } from "../../course-access.service.ts";
import { createExerciseForLesson, listLessonExercises } from "../exercise/exercise.service.ts";
import type { exerciseSchema } from "../exercise/exercise.validation.ts";
import type { lessonBlockSchema, lessonWordSchema } from "./lesson-assets.validation.ts";
import type { z } from "zod";

type LessonBlockInput = z.infer<typeof lessonBlockSchema>;
type ExerciseInput = z.infer<typeof exerciseSchema>;
type LessonWordInput = z.infer<typeof lessonWordSchema>;

async function getLessonCourseId(lessonId: string) {
  const lesson = await db.orm.public.Lesson.where({ id: lessonId }).first();
  if (!lesson) throw new AppError(404, "Lesson not found");
  const module = await db.orm.public.CourseModule.where({ id: lesson.moduleId }).first();
  if (!module) throw new AppError(404, "Course module not found");
  return module.courseId;
}

export async function createLessonBlock(lessonId: string, data: LessonBlockInput, userId: string) {
  const courseId = await getLessonCourseId(lessonId);
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, courseId, userId, ["OWNER", "EDITOR"]);
    return tx.orm.public.LessonBlock.create({ ...data, lessonId });
  });
}

export async function listLessonBlocks(lessonId: string, userId: string) {
  await getLessonForViewer(lessonId, userId);
  return db.orm.public.LessonBlock.where({ lessonId }).orderBy((block) => block.order.asc()).all();
}

export async function createExercise(lessonId: string, data: ExerciseInput, userId: string) {
  return createExerciseForLesson(lessonId, data, userId);
}

export async function listExercises(lessonId: string, userId: string) {
  return listLessonExercises(lessonId, userId);
}

export async function addLessonWord(lessonId: string, data: LessonWordInput, userId: string) {
  const courseId = await getLessonCourseId(lessonId);
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, courseId, userId, ["OWNER", "EDITOR"]);
    const word = await tx.orm.public.Word.where({ id: data.wordId }).first();
    if (!word || word.status === "ARCHIVED") throw new AppError(404, "Vocabulary word not found");
    const existing = await tx.orm.public.LessonWord.where({ lessonId, wordId: data.wordId }).first();
    if (existing) throw new AppError(409, "Vocabulary word is already attached to this lesson");
    return tx.orm.public.LessonWord.create({ lessonId, wordId: data.wordId, order: data.order });
  });
}

export async function listLessonWords(lessonId: string, userId: string) {
  const { module } = await getLessonForViewer(lessonId, userId);
  const lessonWords = await db.orm.public.LessonWord.where({ lessonId }).orderBy((item) => item.order.asc()).all();
  const canViewDrafts = await canViewCourse(module.courseId, userId);

  const visibleWords = [];
  for (const lessonWord of lessonWords) {
    const word = await db.orm.public.Word.where({ id: lessonWord.wordId }).first();
    if (word && word.status !== "ARCHIVED" && (canViewDrafts || word.status === "PUBLISHED")) visibleWords.push(lessonWord);
  }
  return visibleWords;
}
