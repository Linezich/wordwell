import { ZodError } from "zod";
import { Temporal } from "@js-temporal/polyfill";
import { AppError } from "../../../errors/app-error.ts";
import { db } from "../../../prisma/db.ts";
import { or } from "@prisma/orm-postgres/orm-client";
import { userHasPermission } from "../../../middleware/require-permission.ts";
import { createPracticeEvent } from "../../practice-events/practice-events.service.ts";
import { getWordById } from "../vocabulary.service.ts";
import { WordStatus } from "../vocabulary.types.ts";
import { authoringContentSchema, publicationIssues, type AuthoringContent, type SaveAuthoringInput, type CheckVocabularyAnswerInput } from "./authoring.validation.ts";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const DOCUMENT_TYPE = "VOCABULARY_AUTHORING";
const documentTitle = (wordId: string) => `vocabulary:${wordId}`;

async function latestRevision(wordId: string, tx: Pick<typeof db, "orm"> = db, publishedOnly = false) {
  let query = tx.orm.public.Exercise.where({ title: documentTitle(wordId), type: DOCUMENT_TYPE });
  if (publishedOnly) query = query.where({ status: "PUBLISHED" });
  return query.orderBy((revision) => revision.order.desc()).first();
}
function decodeContent(data: unknown): AuthoringContent {
  if (!data || typeof data !== "object" || !("content" in data)) throw new AppError(500, "Invalid vocabulary revision");
  return authoringContentSchema.parse(data.content);
}
async function assertCanAuthor(userId: string, wordId: string) {
  const word = await db.orm.public.Word.where({ id: wordId }).first();
  if (!word) throw new AppError(404, "Word not found");
  if (word.status === "ARCHIVED") throw new AppError(409, "Archived words cannot be edited");
  if (word.status === WordStatus.PERSONAL) {
    if (word.createdById === userId || await userHasPermission(userId, "vocabulary.edit") || await userHasPermission(userId, "vocabulary.publish")) return word;
    throw new AppError(404, "Word not found");
  }
  if (word.status === WordStatus.SUBMITTED) {
    if (word.createdById === userId || await userHasPermission(userId, "vocabulary.edit") || await userHasPermission(userId, "vocabulary.publish")) return word;
    throw new AppError(404, "Word not found");
  }
  if (await userHasPermission(userId, "vocabulary.edit")) return word;
  if (word.status === "DRAFT" && word.createdById === userId && await userHasPermission(userId, "vocabulary.create")) return word;
  throw new AppError(403, "You do not have permission to edit this word");
}
async function validateLanguages(content: AuthoringContent, tx: Tx) {
  for (const id of new Set([content.languageId, ...content.translations.map((t) => t.languageId)])) {
    if (!await tx.orm.public.Language.where({ id }).first()) throw new AppError(400, "A selected language no longer exists");
  }
}
async function validateCategories(content: AuthoringContent, tx: Tx) {
  if (!content.categoryIds.length) return;
  const categories = await tx.orm.public.Category.where((category) => category.id.in(content.categoryIds)).all();
  if (categories.length !== new Set(content.categoryIds).size) throw new AppError(400, "One or more selected categories no longer exist");
}
async function applyCategories(tx: Tx, wordId: string, categoryIds: string[]) {
  await tx.orm.public.WordCategory.where({ wordId }).deleteAndCount();
  for (const categoryId of categoryIds) await tx.orm.public.WordCategory.create({ wordId, categoryId });
}
export async function getVocabularyAuthoring(wordId: string, userId: string) {
  const word = await assertCanAuthor(userId, wordId);
  const revision = await latestRevision(wordId);
  if (revision) return { wordId, revisionId: revision.id, revision: revision.order, status: word.status, revisionStatus: revision.status, content: decodeContent(revision.data) };
  const [definitions, translations, examples] = await Promise.all([
    db.orm.public.Definition.where({ wordId }).all(),
    db.orm.public.Translation.where({ wordId }).all(),
    db.orm.public.ExampleSentence.where({ wordId }).all(),
  ]);
  const detail = { ...word, definitions, translations, examples };
  return {
    wordId, revisionId: null, revision: 0, status: word.status, revisionStatus: "DRAFT",
    content: {
      text: detail.text, languageId: detail.languageId, level: detail.level,
      pronunciation: { us: "", uk: "" },
      imageUrl: "",
      imageAlt: "",
      definitions: detail.definitions.map(({ id, partOfSpeech, meaning }) => ({ id, partOfSpeech, meaning })),
      translations: detail.translations.map(({ languageId, text }) => ({ languageId, text })),
      examples: detail.examples.map(({ sentence, translation }) => ({ sentence, translation: translation ?? "" })),
      categoryIds: (await db.orm.public.WordCategory.where({ wordId }).all()).map((relation) => relation.categoryId),
      questions: [],
    },
  };
}
export async function saveVocabularyAuthoring(wordId: string | null, userId: string, input: SaveAuthoringInput) {
  if (wordId) {
    const word = await assertCanAuthor(userId, wordId);
    if (word.status === WordStatus.PERSONAL || word.status === WordStatus.SUBMITTED) throw new AppError(409, "Private and submitted cards cannot be edited through shared vocabulary authoring");
  }
  else if (!(await userHasPermission(userId, "vocabulary.create"))) throw new AppError(403, "You do not have permission to create words");
  return db.transaction(async (tx) => {
    await validateLanguages(input.content, tx);
    await validateCategories(input.content, tx);
    let word;
    if (wordId) {
      const count = await tx.orm.public.Word.where({ id: wordId }).where((w) => w.status.neq("ARCHIVED"))
        .updateAndCount({ updatedAt: Temporal.Now.instant() });
      if (!count) throw new AppError(409, "Word is no longer editable");
      word = (await tx.orm.public.Word.where({ id: wordId }).first())!;
    } else {
      if (input.baseRevisionId) throw new AppError(409, "A new word cannot reference an existing revision");
      word = await tx.orm.public.Word.create({ text: input.content.text, languageId: input.content.languageId, level: input.content.level, status: "DRAFT", createdById: userId });
    }
    // Locking the word above serializes revision allocation and stale-write checks.
    const previous = await latestRevision(word.id, tx);
    if ((previous?.id ?? null) !== input.baseRevisionId) throw new AppError(409, "This word changed in another editor. Reload before saving to avoid overwriting it.");
    const revision = await tx.orm.public.Exercise.create({
      title: documentTitle(word.id), type: DOCUMENT_TYPE, status: "DRAFT", order: (previous?.order ?? 0) + 1,
      data: { version: 1, wordId: word.id, authorId: userId, content: input.content },
    });
    // Draft labels remain current; published content changes only on publish.
    if (word.status === "DRAFT") await tx.orm.public.Word.where({ id: word.id }).update({ text: input.content.text, languageId: input.content.languageId, level: input.content.level });
    return { wordId: word.id, revisionId: revision.id, revision: revision.order, status: word.status, revisionStatus: revision.status, content: input.content };
  });
}

/** Create a learner-owned card and place it directly in that learner's inventory. */
export async function createPersonalVocabulary(userId: string, content: AuthoringContent, visibility: "PUBLIC" | "PRIVATE" = "PUBLIC") {
  const issues = publicationIssues(content);
  if (issues.length) throw new ZodError(issues.map((issue) => ({ ...issue, code: "custom" as const })));
  const canPublish = await userHasPermission(userId, "vocabulary.publish");
  const status = visibility === "PRIVATE" ? WordStatus.PERSONAL : canPublish ? WordStatus.PUBLISHED : WordStatus.SUBMITTED;

  return db.transaction(async (tx) => {
    await validateLanguages(content, tx);
    await validateCategories(content, tx);
    const word = await tx.orm.public.Word.create({
      text: content.text,
      languageId: content.languageId,
      level: content.level,
      status,
      createdById: userId,
    });

    for (const definition of content.definitions) {
      await tx.orm.public.Definition.create({ ...definition, wordId: word.id });
    }
    for (const translation of content.translations) {
      await tx.orm.public.Translation.create({ ...translation, wordId: word.id });
    }
    for (const example of content.examples) {
      await tx.orm.public.ExampleSentence.create({
        wordId: word.id,
        sentence: example.sentence,
        translation: example.translation || null,
      });
    }
    await applyCategories(tx, word.id, content.categoryIds);

    const revision = await tx.orm.public.Exercise.create({
      title: documentTitle(word.id),
      type: DOCUMENT_TYPE,
      status: "PUBLISHED",
      order: 1,
      data: { version: 1, wordId: word.id, authorId: userId, content },
    });
    await tx.orm.public.UserWord.create({ userId, wordId: word.id });

    return {
      wordId: word.id,
      revisionId: revision.id,
      revision: 1,
      status,
      revisionStatus: "PUBLISHED",
      content,
    };
  });
}
async function applyAuthoredContent(tx: Tx, wordId: string, content: AuthoringContent) {
  const existingDefinitions = await tx.orm.public.Definition.where({ wordId }).all();
  const keep = new Set(content.definitions.map((definition) => definition.id));
  for (const old of existingDefinitions) if (!keep.has(old.id)) await tx.orm.public.Definition.where({ id: old.id }).delete();
  for (const definition of content.definitions) {
    const row = await tx.orm.public.Definition.where({ id: definition.id }).first();
    if (row && row.wordId !== wordId) throw new AppError(400, "A meaning belongs to another word");
    if (row) await tx.orm.public.Definition.where({ id: row.id }).update({ meaning: definition.meaning, partOfSpeech: definition.partOfSpeech });
    else await tx.orm.public.Definition.create({ ...definition, wordId });
  }
  await tx.orm.public.Translation.where({ wordId }).deleteAndCount();
  for (const translation of content.translations) await tx.orm.public.Translation.create({ ...translation, wordId });
  await tx.orm.public.ExampleSentence.where({ wordId }).deleteAndCount();
  for (const example of content.examples) await tx.orm.public.ExampleSentence.create({ ...example, wordId });
}

/** Update an owner's private card or let vocabulary editors update it without publishing it. */
export async function savePersonalVocabulary(wordId: string, userId: string, input: SaveAuthoringInput) {
  const current = await db.orm.public.Word.where({ id: wordId }).first();
  if (!current || ![WordStatus.PERSONAL, WordStatus.SUBMITTED].includes(current.status as WordStatus)) throw new AppError(404, "Private word not found");
  const mayEdit = current.createdById === userId || await userHasPermission(userId, "vocabulary.edit") || await userHasPermission(userId, "vocabulary.publish");
  if (!mayEdit) throw new AppError(403, "You do not have permission to edit this private word");
  const issues = publicationIssues(input.content);
  if (issues.length) throw new ZodError(issues.map((issue) => ({ ...issue, code: "custom" as const })));

  return db.transaction(async (tx) => {
    const locked = await tx.orm.public.Word.where({ id: wordId })
      .updateAndCount({ updatedAt: Temporal.Now.instant() });
    if (!locked) throw new AppError(404, "Private word not found");
    const word = await tx.orm.public.Word.where({ id: wordId }).first();
    if (!word || ![WordStatus.PERSONAL, WordStatus.SUBMITTED].includes(word.status as WordStatus)) throw new AppError(409, "This word is no longer private");
    const revisionBefore = await latestRevision(wordId, tx);
    if ((revisionBefore?.id ?? null) !== input.baseRevisionId) throw new AppError(409, "This word changed in another editor. Reload before saving.");
    await validateLanguages(input.content, tx);
    await validateCategories(input.content, tx);
    await applyAuthoredContent(tx, wordId, input.content);
    await applyCategories(tx, wordId, input.content.categoryIds);
    const revision = await tx.orm.public.Exercise.create({
      title: documentTitle(wordId), type: DOCUMENT_TYPE, status: "PUBLISHED", order: (revisionBefore?.order ?? 0) + 1,
      data: { version: 1, wordId, authorId: userId, content: input.content },
    });
    await tx.orm.public.Word.where({ id: wordId }).update({
      text: input.content.text, languageId: input.content.languageId, level: input.content.level, updatedAt: Temporal.Now.instant(),
    });
    return { wordId, revisionId: revision.id, revision: revision.order, status: word.status, revisionStatus: revision.status, content: input.content };
  });
}

/** Retire a private/submitted card without deleting its practice history or related records. */
export async function deletePersonalVocabulary(wordId: string, userId: string) {
  const word = await db.orm.public.Word.where({ id: wordId }).first();
  if (!word || ![WordStatus.PERSONAL, WordStatus.SUBMITTED].includes(word.status as WordStatus)) throw new AppError(404, "Private word not found");
  if (word.createdById !== userId && !(await userHasPermission(userId, "vocabulary.delete"))) throw new AppError(404, "Private word not found");
  const archived = await db.orm.public.Word.where({ id: wordId, createdById: word.createdById, status: word.status })
    .updateAndCount({ status: WordStatus.ARCHIVED, updatedAt: Temporal.Now.instant() });
  if (!archived) throw new AppError(409, "This word changed before it could be deleted");
  return { success: true as const, id: wordId, status: WordStatus.ARCHIVED };
}
/** Lists only the caller's own private, submitted, and published cards. */
export async function listPersonalVocabulary(userId: string) {
  const words = await db.orm.public.Word.where({ createdById: userId })
    .where((word) => or(word.status.eq(WordStatus.PERSONAL), or(word.status.eq(WordStatus.SUBMITTED), word.status.eq(WordStatus.PUBLISHED))))
    .orderBy((word) => word.updatedAt.desc())
    .all();
  return Promise.all(words.map(async (word) => {
    const [definitions, translations, examples, revision] = await Promise.all([
      db.orm.public.Definition.where({ wordId: word.id }).all(),
      db.orm.public.Translation.where({ wordId: word.id }).all(),
      db.orm.public.ExampleSentence.where({ wordId: word.id }).all(),
      latestRevision(word.id, db, true),
    ]);
    const content = revision ? decodeContent(revision.data) : null;
    return { ...word, definitions, translations, examples, pronunciation: content?.pronunciation ?? { us: "", uk: "" } };
  }));
}
export async function requestPersonalVocabularyPublication(wordId: string, userId: string) {
  const word = await db.orm.public.Word.where({ id: wordId }).first();
  if (!word || word.createdById !== userId) throw new AppError(404, "Word not found");
  if (word.status !== WordStatus.PERSONAL && word.status !== WordStatus.SUBMITTED) throw new AppError(409, "Only a private or submitted personal card can be published");
  const revision = await latestRevision(wordId, db, true);
  if (!revision) throw new AppError(409, "Save a complete card before requesting publication");
  const content = decodeContent(revision.data);
  const issues = publicationIssues(content);
  if (issues.length) throw new ZodError(issues.map((issue) => ({ ...issue, code: "custom" as const })));
  if (await userHasPermission(userId, "vocabulary.publish")) {
    const result = await db.orm.public.Word.where({ id: wordId, createdById: userId })
      .where((word) => or(word.status.eq(WordStatus.PERSONAL), word.status.eq(WordStatus.SUBMITTED)))
      .updateAndCount({ status: WordStatus.PUBLISHED, updatedAt: Temporal.Now.instant() });
    if (!result) throw new AppError(409, "This card changed before it could be published");
    return { success: true as const, id: wordId, status: WordStatus.PUBLISHED };
  }
  if (word.status === WordStatus.SUBMITTED) return { success: true as const, id: wordId, status: WordStatus.SUBMITTED };
  const result = await db.orm.public.Word.where({ id: wordId, createdById: userId, status: WordStatus.PERSONAL })
    .updateAndCount({ status: WordStatus.SUBMITTED, updatedAt: Temporal.Now.instant() });
  if (!result) throw new AppError(409, "This card changed before it could be submitted");
  return { success: true as const, id: wordId, status: WordStatus.SUBMITTED };
}
export async function getLatestVocabularyRevisionId(wordId: string) {
  return (await latestRevision(wordId))?.id ?? null;
}
export async function publishVocabularyAuthoring(wordId: string, revisionId: string, userId: string) {
  if (!(await userHasPermission(userId, "vocabulary.publish"))) throw new AppError(403, "You do not have permission to publish words");
  const word = await db.orm.public.Word.where({ id: wordId }).first();
  if (!word || word.status === WordStatus.PERSONAL) throw new AppError(404, "Word not found");
  return db.transaction(async (tx) => {
    const count = await tx.orm.public.Word.where({ id: wordId }).where((w) => w.status.neq("ARCHIVED"))
      .updateAndCount({ updatedAt: Temporal.Now.instant() });
    if (!count) throw new AppError(409, "Word is no longer publishable");
    const revision = await latestRevision(wordId, tx);
    if (!revision || revision.id !== revisionId) throw new AppError(409, "A newer draft exists. Reload before publishing.");
    const content = decodeContent(revision.data);
    const issues = publicationIssues(content);
    if (issues.length) throw new ZodError(issues.map((issue) => ({ ...issue, code: "custom" as const })));
    await validateLanguages(content, tx);
    await validateCategories(content, tx);
    await applyAuthoredContent(tx, wordId, content);
    await applyCategories(tx, wordId, content.categoryIds);
    await tx.orm.public.Word.where({ id: wordId }).update({ text: content.text, languageId: content.languageId, level: content.level, status: "PUBLISHED", updatedAt: Temporal.Now.instant() });
    await tx.orm.public.Exercise.where({ id: revision.id }).update({ status: "PUBLISHED" });
    return { wordId, revisionId: revision.id, revision: revision.order, status: "PUBLISHED", revisionStatus: "PUBLISHED", content };
  });
}

function shuffled<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}
export async function getVocabularyQuestions(wordId: string, userId: string) {
  const word = await getWordById(wordId, userId);
  if (word.status !== "PUBLISHED" && !([WordStatus.PERSONAL, WordStatus.SUBMITTED].includes(word.status as WordStatus) && word.createdById === userId)) throw new AppError(404, "Word not found");
  const revision = await latestRevision(wordId, db, true);
  if (!revision) return { revisionId: null, questions: [] };
  const content = decodeContent(revision.data);
  return {
    revisionId: revision.id,
    questions: content.questions.filter((q) => q.enabled).map((q) => ({
      id: q.id, type: q.type,
      prompt: q.prompt || (q.type === "REVERSE_CHOICE" ? content.definitions.find((d) => d.id === q.definitionId)?.meaning ?? "" : content.text),
      hint: q.hint, options: q.type === "RECALL" ? [] : shuffled(q.options),
    })),
  };
}
export async function checkVocabularyAnswer(wordId: string, userId: string, input: CheckVocabularyAnswerInput) {
  const word = await getWordById(wordId, userId);
  if (word.status !== "PUBLISHED" && !([WordStatus.PERSONAL, WordStatus.SUBMITTED].includes(word.status as WordStatus) && word.createdById === userId)) throw new AppError(404, "Word not found");
  const revision = await db.orm.public.Exercise.where({ id: input.revisionId, title: documentTitle(wordId), type: DOCUMENT_TYPE, status: "PUBLISHED" }).first();
  if (!revision) throw new AppError(404, "Published question set not found");
  const content = decodeContent(revision.data);
  const question = content.questions.find((q) => q.id === input.questionId && q.enabled);
  if (!question) throw new AppError(404, "Question not found");
  if (question.type !== "RECALL" && !question.options.some((o) => o.id === input.optionId)) throw new AppError(400, "Select an available option");
  const correct = question.type === "RECALL" ? input.selfAssessment ?? null : input.optionId === question.correctOptionId;
  if (question.type !== "RECALL" && input.idempotencyKey) {
    // Grade on the server and bind retries to this exact revision and selection.
    await createPracticeEvent(userId, {
      wordId, idempotencyKey: input.idempotencyKey, activityType: "RECOGNITION", payloadVersion: 1,
      result: { correct: correct as boolean, authoredQuestion: { revisionId: revision.id, questionId: question.id, optionId: input.optionId! } },
    });
  }
  return {
    questionId: question.id,
    correct,
    correctOptionId: question.type === "RECALL" ? null : question.correctOptionId,
    meaning: content.definitions.find((d) => d.id === question.definitionId)?.meaning ?? "",
    explanation: question.explanation,
  };
}
