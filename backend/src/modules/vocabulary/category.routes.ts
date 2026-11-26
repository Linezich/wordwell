import { Router, type Response } from "express";
import { z } from "zod";
import { AppError } from "../../errors/app-error.ts";
import { authMiddleware, type AuthRequest } from "../../middleware/authenticate.ts";
import { requirePermission } from "../../middleware/require-permission.ts";
import { asyncHandler } from "../../utils/async-handler.ts";
import { createVocabularyCategory, deleteVocabularyCategory, listVocabularyCategories, updateVocabularyCategory } from "./category.service.ts";

export const vocabularyCategoryRouter = Router();
const categoryIdSchema = z.string().uuid();
const categorySchema = z.object({ name: z.string().trim().min(1).max(80), description: z.string().trim().max(500).nullable().optional().default(null) });

function categoryId(req: AuthRequest) {
  const result = categoryIdSchema.safeParse(req.params.id);
  if (!result.success) throw new AppError(400, "Invalid category id");
  return result.data;
}

async function list(_req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json({ items: await listVocabularyCategories() });
}
async function create(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  const data = categorySchema.parse(req.body);
  res.status(201).json(await createVocabularyCategory(data.name, data.description));
}
async function rename(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  const data = categorySchema.parse(req.body);
  res.json(await updateVocabularyCategory(categoryId(req), data.name, data.description));
}
async function remove(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json(await deleteVocabularyCategory(categoryId(req)));
}

vocabularyCategoryRouter.get("/categories", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(list));
vocabularyCategoryRouter.post("/categories", authMiddleware, requirePermission("vocabulary.edit"), asyncHandler(create));
vocabularyCategoryRouter.patch("/categories/:id", authMiddleware, requirePermission("vocabulary.edit"), asyncHandler(rename));
vocabularyCategoryRouter.delete("/categories/:id", authMiddleware, requirePermission("vocabulary.edit"), asyncHandler(remove));
