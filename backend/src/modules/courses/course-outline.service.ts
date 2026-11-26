import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";
import { assertCourseMutationAccess } from "./course-access.service.ts";

export type MoveInput = { direction: "up" | "down"; expectedNeighborId: string };

function adjacent<T extends { id: string; order: number }>(items: T[], id: string, input: MoveInput) {
  const index = items.findIndex((item) => item.id === id);
  const item = items[index];
  const neighbor = items[index + (input.direction === "up" ? -1 : 1)];
  if (!item) throw new AppError(404, "Item not found");
  if (!neighbor || neighbor.id !== input.expectedNeighborId) throw new AppError(409, "The order changed. Refresh the outline before moving this item again.");
  const temporary = Math.min(0, ...items.map((entry) => entry.order)) - 1;
  if (temporary < -2147483648) throw new AppError(409, "The outline positions need to be normalized before reordering.");
  return { item, neighbor, temporary };
}

export async function moveChapter(id: string, input: MoveInput, userId: string) {
  const chapter = await db.orm.public.CourseModule.where({ id }).first();
  if (!chapter) throw new AppError(404, "Chapter not found");
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, chapter.courseId, userId, ["OWNER", "EDITOR"]);
    const items = await tx.orm.public.CourseModule.where({ courseId: chapter.courseId }).orderBy((item) => item.order.asc()).all();
    const { item, neighbor, temporary } = adjacent(items, id, input);
    // Free one unique position before swapping; all three writes commit together.
    await tx.orm.public.CourseModule.where({ id }).update({ order: temporary });
    await tx.orm.public.CourseModule.where({ id: neighbor.id }).update({ order: item.order });
    await tx.orm.public.CourseModule.where({ id }).update({ order: neighbor.order });
    return tx.orm.public.CourseModule.where({ courseId: chapter.courseId }).orderBy((entry) => entry.order.asc()).all();
  });
}

export async function moveLesson(id: string, input: MoveInput, userId: string) {
  const lesson = await db.orm.public.Lesson.where({ id }).first();
  if (!lesson) throw new AppError(404, "Lesson not found");
  const chapter = await db.orm.public.CourseModule.where({ id: lesson.moduleId }).first();
  if (!chapter) throw new AppError(404, "Chapter not found");
  return db.transaction(async (tx) => {
    await assertCourseMutationAccess(tx, chapter.courseId, userId, ["OWNER", "EDITOR"]);
    const items = await tx.orm.public.Lesson.where({ moduleId: chapter.id }).orderBy((item) => item.order.asc()).all();
    const { item, neighbor, temporary } = adjacent(items, id, input);
    await tx.orm.public.Lesson.where({ id }).update({ order: temporary });
    await tx.orm.public.Lesson.where({ id: neighbor.id }).update({ order: item.order });
    await tx.orm.public.Lesson.where({ id }).update({ order: neighbor.order });
    return tx.orm.public.Lesson.where({ moduleId: chapter.id }).orderBy((entry) => entry.order.asc()).all();
  });
}
