import { Temporal } from "@js-temporal/polyfill";
import { AppError } from "../../errors/app-error.ts";
import { db } from "../../prisma/db.ts";

export async function listVocabularyCategories() {
  return db.orm.public.Category.orderBy((category) => category.name.asc()).all();
}

export async function createVocabularyCategory(name: string, description: string | null = null) {
  const normalized = name.trim();
  if (await db.orm.public.Category.where({ name: normalized }).first()) {
    throw new AppError(409, "A category with this name already exists");
  }
  return db.orm.public.Category.create({ name: normalized, description: description?.trim() || null });
}

export async function updateVocabularyCategory(categoryId: string, name: string, description: string | null = null) {
  const category = await db.orm.public.Category.where({ id: categoryId }).first();
  if (!category) throw new AppError(404, "Category not found");
  const normalized = name.trim();
  if (await db.orm.public.Category.where({ name: normalized }).where((row) => row.id.neq(categoryId)).first()) {
    throw new AppError(409, "A category with this name already exists");
  }
  await db.orm.public.Category.where({ id: categoryId }).update({ name: normalized, description: description?.trim() || null, updatedAt: Temporal.Now.instant() });
  return { ...category, name: normalized, description: description?.trim() || null };
}

export async function deleteVocabularyCategory(categoryId: string) {
  return db.transaction(async (tx) => {
    const category = await tx.orm.public.Category.where({ id: categoryId }).first();
    if (!category) throw new AppError(404, "Category not found");
    await tx.orm.public.WordCategory.where({ categoryId }).deleteAndCount();
    await tx.orm.public.Category.where({ id: categoryId }).deleteAndCount();
    return { success: true as const, id: categoryId };
  });
}
