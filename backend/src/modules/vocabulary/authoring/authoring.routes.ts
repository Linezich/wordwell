import { Router, type Response } from "express";
import { authMiddleware, type AuthRequest } from "../../../middleware/authenticate.ts";
import { requirePermission } from "../../../middleware/require-permission.ts";
import { asyncHandler } from "../../../utils/async-handler.ts";
import { AppError } from "../../../errors/app-error.ts";
import { wordIdSchema } from "../vocabulary.validation.ts";
import { saveAuthoringSchema, publishAuthoringSchema, checkVocabularyAnswerSchema, createPersonalVocabularySchema } from "./authoring.validation.ts";
import { getVocabularyAuthoring, saveVocabularyAuthoring, savePersonalVocabulary, publishVocabularyAuthoring, getVocabularyQuestions, checkVocabularyAnswer, createPersonalVocabulary, listPersonalVocabulary, requestPersonalVocabularyPublication, deletePersonalVocabulary } from "./authoring.service.ts";

export const vocabularyAuthoringRouter = Router();
function actor(req: AuthRequest) {
  if (!req.user) throw new AppError(401, "Authentication required");
  return req.user.id;
}
function wordId(req: AuthRequest) {
  const parsed = wordIdSchema.safeParse(req.params.id);
  if (!parsed.success) throw new AppError(400, "Invalid word id");
  return parsed.data;
}
async function create(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.status(201).json(await saveVocabularyAuthoring(null, actor(req), saveAuthoringSchema.parse(req.body)));
}
async function createPersonal(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  const input = createPersonalVocabularySchema.parse(req.body);
  res.status(201).json(await createPersonalVocabulary(actor(req), input.content, input.visibility));
}
async function listPersonal(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json({ items: await listPersonalVocabulary(actor(req)) });
}
async function submitPersonal(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json(await requestPersonalVocabularyPublication(wordId(req), actor(req)));
}
async function savePersonal(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json(await savePersonalVocabulary(wordId(req), actor(req), saveAuthoringSchema.parse(req.body)));
}
async function deletePersonal(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json(await deletePersonalVocabulary(wordId(req), actor(req)));
}
async function read(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json(await getVocabularyAuthoring(wordId(req), actor(req)));
}
async function save(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json(await saveVocabularyAuthoring(wordId(req), actor(req), saveAuthoringSchema.parse(req.body)));
}
async function publish(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json(await publishVocabularyAuthoring(wordId(req), publishAuthoringSchema.parse(req.body).revisionId, actor(req)));
}
async function questions(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json(await getVocabularyQuestions(wordId(req), actor(req)));
}
async function check(req: AuthRequest, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  res.json(await checkVocabularyAnswer(wordId(req), actor(req), checkVocabularyAnswerSchema.parse(req.body)));
}
vocabularyAuthoringRouter.post("/authoring", authMiddleware, requirePermission("vocabulary.create"), asyncHandler(create));
vocabularyAuthoringRouter.post("/personal/authoring", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(createPersonal));
vocabularyAuthoringRouter.get("/personal", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(listPersonal));
vocabularyAuthoringRouter.post("/personal/:id/request-publication", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(submitPersonal));
vocabularyAuthoringRouter.put("/personal/:id/authoring", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(savePersonal));
vocabularyAuthoringRouter.delete("/personal/:id", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(deletePersonal));
vocabularyAuthoringRouter.get("/words/:id/authoring", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(read));
vocabularyAuthoringRouter.put("/words/:id/authoring", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(save));
vocabularyAuthoringRouter.post("/words/:id/authoring/publish", authMiddleware, requirePermission("vocabulary.publish"), asyncHandler(publish));
vocabularyAuthoringRouter.get("/words/:id/practice-questions", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(questions));
vocabularyAuthoringRouter.post("/words/:id/practice-questions/check", authMiddleware, requirePermission("vocabulary.view"), asyncHandler(check));
