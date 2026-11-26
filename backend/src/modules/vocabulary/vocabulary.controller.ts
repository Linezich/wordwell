import type { Response } from "express";
import { getLatestVocabularyRevisionId, publishVocabularyAuthoring } from "./authoring/authoring.service.ts";

import type {
  AuthRequest,
} from "../../middleware/authenticate.ts";

import {
  AppError,
} from "../../errors/app-error.ts";
import { getPracticeEventHistory } from "../practice-events/practice-events.service.ts";
import { practiceEventHistoryQuerySchema } from "../practice-events/practice-events.validation.ts";

import {
  createWordSchema,
  deleteAllWordsSchema,
  adminWordQuerySchema,
  catalogQuerySchema,
  knowledgeMapGroupParamsSchema,
  knowledgeMapQuerySchema,
  updateWordSchema,
  inventoryQuerySchema,
  saveWordToInventorySchema,
  wordIdSchema,
} from "./vocabulary.validation.ts";

import {
  createWord,
  updateWord,
  archiveWord,
  archiveAllWords,
  getInventoryWordDetail,
  getWords,
  listAdminWords,
  getVocabularyKnowledgeMap,
  listVocabularyKnowledgeGroup,
  listLanguages,
  getWordById,
  listInventoryWords,
  publishWord,
  removeWordFromInventory,
  saveWordToInventory,
} from "./vocabulary.service.ts";


export async function createWordController(
  req: AuthRequest,
  res: Response,
): Promise<void> {

  const result =
    createWordSchema.safeParse(
      req.body,
    );


  if (!result.success) {

    res.status(400).json({
      message: "Validation failed",
      errors: result.error.issues,
    });

    return;
  }


  if (!req.user) {

    throw new AppError(
      401,
      "Authentication required",
    );

  }


  const word =
    await createWord(
      result.data,
      req.user.id,
    );


  res.status(201).json(word);
}



export async function getWordsController(
  req: AuthRequest,
  res: Response,
): Promise<void> {

  if (!req.user) throw new AppError(401, "Authentication required");
  const parsed = catalogQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(200).json(await getWords(req.user.id, parsed.data));

}

export async function listLanguagesController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  res.status(200).json(await listLanguages());
}

export async function listAdminWordsController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsed = adminWordQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(200).json(await listAdminWords(req.user.id, parsed.data));
}

export async function getVocabularyKnowledgeMapController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsed = knowledgeMapQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  res.status(200).json(await getVocabularyKnowledgeMap(req.user.id, parsed.data));
}

export async function listVocabularyKnowledgeGroupController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const params = knowledgeMapGroupParamsSchema.safeParse(req.params);
  const query = knowledgeMapQuerySchema.safeParse(req.query);
  if (!params.success || !query.success) {
    res.status(400).json({
      message: "Validation failed",
      errors: [
        ...(!params.success ? params.error.issues : []),
        ...(!query.success ? query.error.issues : []),
      ],
    });
    return;
  }
  res.status(200).json(await listVocabularyKnowledgeGroup(req.user.id, params.data.group, query.data));
}



export async function getWordController(
  req: AuthRequest,
  res: Response,
): Promise<void> {

  if (!req.user) throw new AppError(401, "Authentication required");

  const parsedId = wordIdSchema.safeParse(req.params.id);
  if (!parsedId.success) throw new AppError(400, "Invalid word id");


  const word =
    await getWordById(parsedId.data, req.user.id);


  res.status(200).json(word);

}

export async function publishWordController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsedId = wordIdSchema.safeParse(req.params.id);
  if (!parsedId.success) throw new AppError(400, "Invalid word id");

  const revisionId = await getLatestVocabularyRevisionId(parsedId.data);
  if (revisionId) await publishVocabularyAuthoring(parsedId.data, revisionId, req.user.id);
  const word = revisionId ? await getWordById(parsedId.data, req.user.id) : await publishWord(parsedId.data, req.user.id);
  res.status(200).json(word);
}

export async function updateWordController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsedId = wordIdSchema.safeParse(req.params.id);
  const parsedBody = updateWordSchema.safeParse(req.body);
  if (!parsedId.success || !parsedBody.success) {
    const errors = [
      ...(!parsedId.success ? parsedId.error.issues : []),
      ...(!parsedBody.success ? parsedBody.error.issues : []),
    ];
    res.status(400).json({ message: "Validation failed", errors });
    return;
  }

  const word = await updateWord(parsedId.data, req.user.id, parsedBody.data);
  res.status(200).json(word);
}

export async function archiveWordController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsedId = wordIdSchema.safeParse(req.params.id);
  if (!parsedId.success) throw new AppError(400, "Invalid word id");

  const result = await archiveWord(parsedId.data);
  res.status(200).json(result);
}

export async function archiveAllWordsController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");

  const parsed = deleteAllWordsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }

  res.status(200).json(await archiveAllWords(req.user.id));
}

export async function saveWordToInventoryController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsed = saveWordToInventorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  const savedWord = await saveWordToInventory(req.user.id, parsed.data.wordId);
  res.status(200).json(savedWord);
}

export async function listInventoryWordsController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsed = inventoryQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }
  const inventory = await listInventoryWords(req.user.id, parsed.data);
  res.status(200).json(inventory);
}

export async function getInventoryWordDetailController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsedId = wordIdSchema.safeParse(req.params.wordId);
  if (!parsedId.success) {
    throw new AppError(400, "Invalid word id");
  }
  const wordId = parsedId.data;

  const parsed = practiceEventHistoryQuerySchema.omit({ wordId: true }).safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.issues });
    return;
  }

  const inventoryWord = await getInventoryWordDetail(req.user.id, wordId);
  const practiceHistory = await getPracticeEventHistory(req.user.id, {
    ...parsed.data,
    wordId,
  });

  res.status(200).json({ ...inventoryWord, practiceHistory });
}

export async function removeWordFromInventoryController(req: AuthRequest, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, "Authentication required");
  const parsedId = wordIdSchema.safeParse(req.params.wordId);
  if (!parsedId.success) {
    throw new AppError(400, "Invalid word id");
  }
  const result = await removeWordFromInventory(req.user.id, parsedId.data);
  res.status(200).json(result);
}
