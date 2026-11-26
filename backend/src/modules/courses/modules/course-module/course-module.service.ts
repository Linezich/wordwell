import { AppError } from "../../../../errors/app-error.ts";
import { db } from "../../../../prisma/db.ts";
import { assertCanViewCourse, assertCourseMutationAccess, canViewCourse } from "../../course-access.service.ts";
import type { CreateCourseModuleInput, UpdateCourseModuleInput } from "./course-module.validation.ts";

async function getModuleOrThrow(id: string) {
  const module = await db.orm.public.CourseModule.where({ id }).first();
  if (!module) throw new AppError(404, "Course module not found");
  return module;
}

export async function createCourseModule(courseId: string, data: CreateCourseModuleInput, userId: string) {
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, courseId, userId, ["OWNER", "EDITOR"]);
    if (await tx.orm.public.CourseModule.where({ courseId, order: data.order }).first()) throw new AppError(409, "A chapter already uses this position. Refresh the outline and try again.");
    return tx.orm.public.CourseModule.create({ ...data, courseId, status: "DRAFT" });
  });
}

export async function getCourseModules(courseId: string, userId: string) {
  await assertCanViewCourse(courseId, userId);
  if (!(await canViewCourse(courseId, userId))) {
    return db.orm.public.CourseModule.where({ courseId, status: "PUBLISHED" })
      .orderBy((module) => module.order.asc()).all();
  }
  return db.orm.public.CourseModule.where({ courseId }).orderBy((module) => module.order.asc()).all();
}

export async function getCourseModule(id: string, userId: string) {
  const module = await getModuleOrThrow(id);
  await assertCanViewCourse(module.courseId, userId);
  if (!(await canViewCourse(module.courseId, userId)) && module.status !== "PUBLISHED") {
    throw new AppError(404, "Course module not found");
  }
  return module;
}

export async function updateCourseModule(id: string, data: UpdateCourseModuleInput, userId: string) {
  const module = await getModuleOrThrow(id);
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, module.courseId, userId, ["OWNER", "EDITOR"]);
    if (data.order !== undefined) { const conflict = await tx.orm.public.CourseModule.where({ courseId: module.courseId, order: data.order }).first(); if (conflict && conflict.id !== id) throw new AppError(409, "A chapter already uses this position. Use Move up or Move down to reorder chapters."); }
    return tx.orm.public.CourseModule.where({ id }).update(data);
  });
}

export async function publishCourseModule(id: string, userId: string) {
  const module = await getModuleOrThrow(id);
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, module.courseId, userId, ["OWNER"]);
    return tx.orm.public.CourseModule.where({ id }).update({ status: "PUBLISHED" });
  });
}

export async function deleteCourseModule(id: string, userId: string) {
  const module = await getModuleOrThrow(id);
  await db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, module.courseId, userId, ["OWNER"]);
    if (await tx.orm.public.Lesson.where({ moduleId: id }).first()) throw new AppError(409, "Only empty chapters can be deleted. Delete its lessons first; lessons with learner attempts are protected.");
    await tx.orm.public.CourseModule.where({ id }).delete();
  });
  return { success: true };
}
