import {
  AppError,
} from "../../errors/app-error.ts";
import { Temporal } from "@js-temporal/polyfill";
import { and, or } from "@prisma/orm-postgres/orm-client";


import {
  db,
} from "../../prisma/db.ts";
import { userHasPermission } from "../../middleware/require-permission.ts";


import type {
  AdminWordQuery,
  CatalogQuery,
  CreateWordInput,
  KnowledgeMapQuery,
  UpdateWordInput,
} from "./vocabulary.validation.ts";
import type { InventoryQuery } from "./vocabulary.validation.ts";
import { WordStatus } from "./vocabulary.types.ts";
import { vocabularyPermissions } from "./vocabulary.permissions.ts";

import { visibleVocabularyWords } from "./vocabulary.visibility.ts";

const UNASSIGNED_LEVEL = "UNASSIGNED";



export async function createWord(
  data: CreateWordInput,
  userId?: string,
) {

  return db.transaction(async (tx) => {
    const language = await tx.orm.public.Language.where({ id: data.languageId }).first();
    if (!language) throw new AppError(404, "Language not found");

    const word = await tx.orm.public.Word.create({
      text: data.text,
      languageId: data.languageId,
      level: data.level,
      status: WordStatus.DRAFT,
      createdById: userId,
    });

    for (const definition of data.definitions) {
      await tx.orm.public.Definition.create({
        wordId: word.id,
        partOfSpeech: definition.partOfSpeech,
        meaning: definition.meaning,
      });
    }

    for (const translation of data.translations ?? []) {
      const translationLanguage = await tx.orm.public.Language
        .where({ id: translation.languageId })
        .first();
      if (!translationLanguage) throw new AppError(404, "Translation language not found");

      await tx.orm.public.Translation.create({
        wordId: word.id,
        languageId: translation.languageId,
        text: translation.text,
      });
    }

    for (const example of data.examples ?? []) {
      await tx.orm.public.ExampleSentence.create({
        wordId: word.id,
        sentence: example.sentence,
        translation: example.translation,
      });
    }

    return word;
  });

}





export async function getWords(userId: string, query: CatalogQuery) {
  const canViewDrafts = await userHasPermission(userId, "vocabulary.publish");
  const escapedSearch = query.search?.replace(/[\\%_]/g, "\\$&");
  let matchingWords = visibleVocabularyWords(canViewDrafts, userId);
  if (query.languageId) matchingWords = matchingWords.where({ languageId: query.languageId });
  const categoryId = query.categoryId;
  if (categoryId) {
    matchingWords = matchingWords.where((word) => word.categories.some((category) => category.categoryId.eq(categoryId)));
  }
  const searchedWords = escapedSearch
    ? matchingWords.where((word) => word.text.ilike(`%${escapedSearch}%`))
    : matchingWords;

  const [items, total] = await Promise.all([
    searchedWords
      .orderBy([(word) => word.text.asc(), (word) => word.id.asc()])
      .limit(query.limit)
      .offset(query.offset)
      .all(),
    searchedWords.aggregate((aggregate) => ({ total: aggregate.count() })),
  ]);

  const wordIds = items.map((word) => word.id);
  const categoryLinks = wordIds.length
    ? await db.orm.public.WordCategory.where((link) => link.wordId.in(wordIds)).all()
    : [];
  const categoryIds = [...new Set(categoryLinks.map((link) => link.categoryId))];
  const categories = categoryIds.length
    ? await db.orm.public.Category.where((category) => category.id.in(categoryIds)).all()
    : [];
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const categoriesByWord = new Map<string, Array<{ id: string; name: string }>>();
  for (const link of categoryLinks) {
    const category = categoryById.get(link.categoryId);
    if (!category) continue;
    const wordCategories = categoriesByWord.get(link.wordId) ?? [];
    wordCategories.push({ id: category.id, name: category.name });
    categoriesByWord.set(link.wordId, wordCategories);
  }
  const authoredRevisions = wordIds.length ? await db.orm.public.Exercise.where((exercise) => exercise.title.in(wordIds.map((id) => `vocabulary:${id}`))).where({ type: "VOCABULARY_AUTHORING", status: "PUBLISHED" }).orderBy((exercise) => exercise.order.desc()).all() : [];
  const imageByWord = new Map<string, { url: string; alt: string }>();
  for (const exercise of authoredRevisions) {
    const wordId = exercise.title.slice("vocabulary:".length);
    if (imageByWord.has(wordId)) continue;
    const data = exercise.data as { content?: { imageUrl?: string; imageAlt?: string } };
    if (data.content?.imageUrl) imageByWord.set(wordId, { url: data.content.imageUrl, alt: data.content.imageAlt ?? "" });
  }

  return {
    items: items.map((word) => ({
      ...word,
      categories: (categoriesByWord.get(word.id) ?? []).sort((left, right) => left.name.localeCompare(right.name)),
      imageUrl: imageByWord.get(word.id)?.url ?? "",
      imageAlt: imageByWord.get(word.id)?.alt ?? "",
    })),
    pagination: {
      limit: query.limit,
      offset: query.offset,
      total: total.total,
      hasMore: query.offset + items.length < total.total,
      nextOffset: query.offset + items.length < total.total ? query.offset + items.length : null,
    },
  };
}

export async function listLanguages() {
  return db.orm.public.Language
    .select("id", "code", "name")
    .orderBy([(language) => language.name.asc(), (language) => language.id.asc()])
    .all();
}

export async function listAdminWords(userId: string, query: AdminWordQuery) {
  const [canPublish, canEdit, canCreate] = await Promise.all([
    userHasPermission(userId, "vocabulary.publish"),
    userHasPermission(userId, "vocabulary.edit"),
    userHasPermission(userId, "vocabulary.create"),
  ]);
  const escapedSearch = query.search?.replace(/[\\%_]/g, "\\$&");
  let matchingWords = canPublish || canEdit
    ? db.orm.public.Word.where((word) => word.status.neq(WordStatus.PERSONAL))
    : canCreate
      ? db.orm.public.Word.where((word) => or(
          word.status.eq(WordStatus.PUBLISHED),
          and(or(word.status.eq(WordStatus.DRAFT), word.status.eq(WordStatus.SUBMITTED)), word.createdById.eq(userId)),
        ))
      : db.orm.public.Word.where({ status: WordStatus.PUBLISHED });

  if (query.status) matchingWords = matchingWords.where({ status: query.status });
  else if (!query.includeArchived) {
    matchingWords = matchingWords.where((word) => word.status.neq(WordStatus.ARCHIVED));
  }
  const searchedWords = escapedSearch
    ? matchingWords.where((word) => word.text.ilike(`%${escapedSearch}%`))
    : matchingWords;

  const [items, total] = await Promise.all([
    searchedWords
      .orderBy([(word) => word.text.asc(), (word) => word.id.asc()])
      .limit(query.limit)
      .offset(query.offset)
      .all(),
    searchedWords.aggregate((aggregate) => ({ total: aggregate.count() })),
  ]);

  return {
    items,
    pagination: {
      limit: query.limit,
      offset: query.offset,
      total: total.total,
      hasMore: query.offset + items.length < total.total,
    },
  };
}

function visibleWordsForUser(userId: string, includeDrafts: boolean) {
  return visibleVocabularyWords(includeDrafts, userId);
}

function knowledgeRelationship(
  saved: boolean,
  practised: boolean,
  selfReportedKnown: boolean | null = null,
  wantsToLearn: boolean | null = null,
) {
  return {
    saved,
    practised,
    selfReportedKnown,
    wantsToLearn,
    // Practice evidence is intentionally not treated as permanent mastery.
    assessment: practised ? "PRACTISED" : "NOT_ASSESSED",
  } as const;
}

export async function getVocabularyKnowledgeMap(userId: string, query: KnowledgeMapQuery) {
  const includeDrafts = await userHasPermission(userId, "vocabulary.publish");
  const visibleWords = visibleWordsForUser(userId, includeDrafts);
  const savedEntries = db.orm.public.UserWord.where({ userId, removedAt: null })
    .where((saved) => saved.word.some((word) => word.status.neq(WordStatus.ARCHIVED)));
  const visibleSavedEntries = savedEntries.where((savedWord) => savedWord.word.some((word) => and(
    word.status.neq(WordStatus.ARCHIVED),
    includeDrafts
    ? or(and(word.status.neq(WordStatus.PERSONAL), word.status.neq(WordStatus.SUBMITTED)), and(or(word.status.eq(WordStatus.PERSONAL), word.status.eq(WordStatus.SUBMITTED)), word.createdById.eq(userId)))
      : or(
          word.status.eq(WordStatus.PUBLISHED),
          and(or(word.status.eq(WordStatus.PERSONAL), word.status.eq(WordStatus.SUBMITTED)), word.createdById.eq(userId)),
        ),
  )));
  const [catalog, saved, practised, known, wantsToLearn, levelRows] = await Promise.all([
    visibleWords.aggregate((aggregate) => ({ total: aggregate.count() })),
    visibleWords
      .where((word) => word.savedByUsers.some((row) => and(row.userId.eq(userId), row.removedAt.isNull())))
      .aggregate((aggregate) => ({ total: aggregate.count() })),
    visibleWords
      .where((word) => word.practiceEvents.some((event) => event.userId.eq(userId)))
      .aggregate((aggregate) => ({ total: aggregate.count() })),
    visibleSavedEntries.where({ selfReportedKnown: true })
      .aggregate((aggregate) => ({ total: aggregate.count() })),
    visibleSavedEntries.where({ wantsToLearn: true })
      .aggregate((aggregate) => ({ total: aggregate.count() })),
    visibleWords.select("level").all(),
  ]);

  const groups = [...new Set(levelRows.map((row) => row.level ?? UNASSIGNED_LEVEL))]
    .sort((a, b) => a.localeCompare(b));

  const groupSummaries = await Promise.all(groups.map(async (group) => {
    const groupWords = visibleWords.where({ level: group === UNASSIGNED_LEVEL ? null : group });
    const [total, savedCount, practisedCount] = await Promise.all([
      groupWords.aggregate((aggregate) => ({ total: aggregate.count() })),
      groupWords.where((word) => word.savedByUsers.some((row) => and(row.userId.eq(userId), row.removedAt.isNull())))
        .aggregate((aggregate) => ({ total: aggregate.count() })),
      groupWords.where((word) => word.practiceEvents.some((event) => event.userId.eq(userId)))
        .aggregate((aggregate) => ({ total: aggregate.count() })),
    ]);
    return {
      key: group,
      label: group === UNASSIGNED_LEVEL ? "Unassigned level" : group,
      total: total.total,
      saved: savedCount.total,
      practised: practisedCount.total,
      notAssessed: Math.max(0, total.total - practisedCount.total),
    };
  }));

  return {
    summary: {
      catalog: catalog.total,
      saved: saved.total,
      practised: practised.total,
      notAssessed: Math.max(0, catalog.total - practised.total),
      selfReportedKnown: { available: true, count: known.total },
      wantsToLearn: { available: true, count: wantsToLearn.total },
    },
    groups: groupSummaries.slice(query.offset, query.offset + query.limit),
    pagination: {
      limit: query.limit,
      offset: query.offset,
      total: groupSummaries.length,
      hasMore: query.offset + query.limit < groupSummaries.length,
    },
  };
}

export async function listVocabularyKnowledgeGroup(userId: string, group: string, query: KnowledgeMapQuery) {
  const includeDrafts = await userHasPermission(userId, "vocabulary.publish");
  const visibleWords = visibleWordsForUser(userId, includeDrafts);
  const level = group === UNASSIGNED_LEVEL ? null : group;
  const words = await visibleWords
    .where({ level })
    .include("savedByUsers", (rows) => rows.where({ userId, removedAt: null }).limit(1))
    .include("practiceEvents", (rows) => rows.where({ userId }).limit(1))
    .orderBy([(word) => word.text.asc(), (word) => word.id.asc()])
    .limit(query.limit)
    .offset(query.offset)
    .all();

  const total = await visibleWords.where({ level }).aggregate((aggregate) => ({ total: aggregate.count() }));
  return {
    group,
    items: words.map(({ savedByUsers, practiceEvents, ...word }) => ({
      word,
      relationship: knowledgeRelationship(
        savedByUsers.length > 0,
        practiceEvents.length > 0,
        savedByUsers[0]?.selfReportedKnown === null || savedByUsers[0] === undefined
          ? null
          : savedByUsers[0].selfReportedKnown === true,
        savedByUsers[0]?.wantsToLearn === null || savedByUsers[0] === undefined
          ? null
          : savedByUsers[0].wantsToLearn === true,
      ),
    })),
    pagination: {
      limit: query.limit,
      offset: query.offset,
      total: total.total,
      hasMore: query.offset + words.length < total.total,
    },
  };
}





export async function getWordById(
  id:string,
  userId: string,
) {


  const word =
    await db.orm.public.Word
      .where({
        id,
      })
      .first();



  if (!word) {

    throw new AppError(
      404,
      "Word not found",
    );

  }

  const isOwnedPersonalWord = (word.status === WordStatus.PERSONAL || word.status === WordStatus.SUBMITTED) && word.createdById === userId;
  if (word.status === WordStatus.PERSONAL && !isOwnedPersonalWord && !(await userHasPermission(userId, "vocabulary.edit")) && !(await userHasPermission(userId, "vocabulary.publish"))) {
    throw new AppError(404, "Word not found");
  }
  if (word.status === WordStatus.SUBMITTED && !isOwnedPersonalWord && !(await userHasPermission(userId, "vocabulary.edit")) && !(await userHasPermission(userId, "vocabulary.publish"))) {
    throw new AppError(404, "Word not found");
  }
  if (word.status !== WordStatus.PUBLISHED && !isOwnedPersonalWord && !(await userHasPermission(userId, "vocabulary.publish"))) {
    throw new AppError(404, "Word not found");
  }

  const [definitions, translations, examples, revision] = await Promise.all([
    db.orm.public.Definition.where({ wordId: id }).all(),
    db.orm.public.Translation.where({ wordId: id }).all(),
    db.orm.public.ExampleSentence.where({ wordId: id }).all(),
    isOwnedPersonalWord
      ? db.orm.public.Exercise.where({ title: `vocabulary:${id}`, type: "VOCABULARY_AUTHORING" }).orderBy((item) => item.order.desc()).first()
      : db.orm.public.Exercise.where({ title: `vocabulary:${id}`, type: "VOCABULARY_AUTHORING", status: "PUBLISHED" }).orderBy((item) => item.order.desc()).first(),
  ]);
  const data = revision?.data as { content?: { pronunciation?: { us?: string; uk?: string }; imageUrl?: string; imageAlt?: string } } | null;
  return { ...word, definitions, translations, examples, pronunciation: { us: data?.content?.pronunciation?.us ?? "", uk: data?.content?.pronunciation?.uk ?? "" }, imageUrl: data?.content?.imageUrl ?? "", imageAlt: data?.content?.imageAlt ?? "" };

}

export async function publishWord(id: string, userId: string) {
  if (!(await userHasPermission(userId, "vocabulary.publish"))) {
    throw new AppError(403, "You do not have permission to perform this action");
  }

  await db.transaction(async (tx) => {
    const word = await tx.orm.public.Word.where({ id }).first();
    if (!word) throw new AppError(404, "Word not found");

    // Retrying a completed publish is safe and does not create related rows.
    if (word.status === WordStatus.PUBLISHED) return;
    if (word.status !== WordStatus.DRAFT) {
      throw new AppError(409, "Word cannot be published from its current status");
    }

    if (!word.text.trim()) {
      throw new AppError(400, "Word text cannot be blank");
    }

    const language = await tx.orm.public.Language.where({ id: word.languageId }).first();
    if (!language) throw new AppError(400, "Word language is required before publishing");

    const definitions = await tx.orm.public.Definition.where({ wordId: id }).all();
    const hasUsableDefinition = definitions.some((definition) =>
      definition.partOfSpeech.trim().length > 0 && definition.meaning.trim().length > 0,
    );
    if (!hasUsableDefinition) {
      throw new AppError(400, "Word must have at least one usable definition before publishing");
    }

    // The status predicate makes the transition conditional. If another request
    // changes the status after the read, this update cannot overwrite it.
    const updated = await tx.orm.public.Word
      .where({ id, status: WordStatus.DRAFT })
      .update({ status: WordStatus.PUBLISHED });

    if (!updated) {
      const latest = await tx.orm.public.Word.where({ id }).first();
      if (!latest) throw new AppError(404, "Word not found");
      if (latest.status === WordStatus.PUBLISHED) return;
      throw new AppError(409, "Word cannot be published from its current status");
    }
  });

  return getWordById(id, userId);

}

export async function updateWord(id: string, userId: string, data: UpdateWordInput) {
  const current = await db.orm.public.Word.where({ id }).first();
  if (!current) throw new AppError(404, "Word not found");
  if (current.status === WordStatus.PERSONAL || current.status === WordStatus.SUBMITTED) throw new AppError(404, "Word not found");
  if (current.status === WordStatus.ARCHIVED) {
    throw new AppError(409, "Archived words cannot be edited");
  }

  await db.transaction(async (tx) => {
    if (data.languageId !== undefined) {
      const language = await tx.orm.public.Language.where({ id: data.languageId }).first();
      if (!language) throw new AppError(404, "Language not found");
    }
    for (const translation of data.translations ?? []) {
      const language = await tx.orm.public.Language.where({ id: translation.languageId }).first();
      if (!language) throw new AppError(404, "Translation language not found");
    }

    const wordUpdate: {
      text?: string;
      languageId?: string;
      level?: string | null;
      updatedAt: Temporal.Instant;
    } = { updatedAt: Temporal.Now.instant() };
    if (data.text !== undefined) wordUpdate.text = data.text;
    if (data.languageId !== undefined) wordUpdate.languageId = data.languageId;
    if (data.level !== undefined) wordUpdate.level = data.level;
    const updatedCount = await tx.orm.public.Word
      .where({ id })
      .where((word) => word.status.neq(WordStatus.ARCHIVED))
      .updateAndCount(wordUpdate);
    if (updatedCount !== 1) {
      throw new AppError(409, "Word is no longer editable. Reload the catalog and try again.");
    }

    if (await tx.orm.public.Exercise.where({ title: `vocabulary:${id}`, type: "VOCABULARY_AUTHORING" }).first()) {
      throw new AppError(409, "This word has authored revisions. Use the advanced vocabulary editor to save and publish changes.");
    }

    if (data.definitions !== undefined) {
      await tx.orm.public.Definition.where({ wordId: id }).deleteAndCount();
      for (const definition of data.definitions) {
        await tx.orm.public.Definition.create({
          wordId: id,
          partOfSpeech: definition.partOfSpeech,
          meaning: definition.meaning,
        });
      }
    }
    if (data.translations !== undefined) {
      await tx.orm.public.Translation.where({ wordId: id }).deleteAndCount();
      for (const translation of data.translations) {
        await tx.orm.public.Translation.create({
          wordId: id,
          languageId: translation.languageId,
          text: translation.text,
        });
      }
    }
    if (data.examples !== undefined) {
      await tx.orm.public.ExampleSentence.where({ wordId: id }).deleteAndCount();
      for (const example of data.examples) {
        await tx.orm.public.ExampleSentence.create({
          wordId: id,
          sentence: example.sentence,
          translation: example.translation,
        });
      }
    }
  });

  return getWordById(id, userId);
}

/**
 * Archive instead of physically deleting a shared word. Existing inventory,
 * lesson links, practice history, and review state remain attached to it.
 */
export async function archiveWord(id: string) {
  const word = await db.orm.public.Word.where({ id }).first();
  if (!word) throw new AppError(404, "Word not found");
  if (word.status === WordStatus.PERSONAL || word.status === WordStatus.SUBMITTED) throw new AppError(404, "Word not found");
  if (word.status !== WordStatus.ARCHIVED) {
    await db.orm.public.Word.where({ id }).update({
      status: WordStatus.ARCHIVED,
      updatedAt: Temporal.Now.instant(),
    });
  }
  return { success: true, id, status: WordStatus.ARCHIVED };
}

/**
 * Archive the catalog without removing inventory, lesson, or practice records.
 * Only active super-admins with the dedicated permission may invoke this.
 * Use the affected-row count, so concurrent archives are not overcounted.
 */
export async function archiveAllWords(userId: string) {
  if (!(await userHasPermission(userId, vocabularyPermissions.deleteAll))) {
    throw new AppError(403, "You do not have permission to perform this action");
  }

  return db.transaction(async (tx) => {
    const role = await tx.orm.public.Role.where({ name: "SUPER_ADMIN" }).first();
    const actor = await tx.orm.public.User.where({ id: userId }).first();
    const assignment = role
      ? await tx.orm.public.UserRole.where({ userId, roleId: role.id }).first()
      : null;
    if (actor?.status !== "ACTIVE" || !assignment) {
      throw new AppError(403, "Only an active SUPER_ADMIN can archive the entire catalog");
    }

    const archivedCount = await tx.orm.public.Word
      .where((word) => and(word.status.neq(WordStatus.ARCHIVED), word.status.neq(WordStatus.PERSONAL), word.status.neq(WordStatus.SUBMITTED)))
      .updateAndCount({ status: WordStatus.ARCHIVED, updatedAt: Temporal.Now.instant() });
    return { success: true, archivedCount };
  });
}

export async function saveWordToInventory(userId: string, wordId: string) {
  const word = await getWordById(wordId, userId);
  if (word.status === WordStatus.ARCHIVED) throw new AppError(404, "Word is no longer available");

  return db.orm.public.UserWord.upsert({
    create: { userId, wordId },
    update: { removedAt: null },
    conflictOn: { userId, wordId },
  });
}

export async function getInventoryWordDetail(userId: string, wordId: string) {
  const savedWord = await db.orm.public.UserWord.where({ userId, wordId, removedAt: null }).first();
  if (!savedWord) throw new AppError(404, "Word is not in your inventory");

  const word = await getWordById(wordId, userId);
  if (word.status === WordStatus.ARCHIVED) throw new AppError(404, "Word is no longer available");
  return { word, savedAt: savedWord.createdAt };
}

export async function listInventoryWords(userId: string, query: InventoryQuery) {
  const canViewDrafts = await userHasPermission(userId, "vocabulary.publish");
  const escapedSearch = query.search?.replace(/[\\%_]/g, "\\$&");
  const visibleWords = visibleVocabularyWords(canViewDrafts, userId)
    .where((word) => word.savedByUsers.some((saved) => and(saved.userId.eq(userId), saved.removedAt.isNull())));

  const searchedWords = escapedSearch
    ? visibleWords.where((word) => word.text.ilike(`%${escapedSearch}%`))
    : visibleWords;

  const [words, total] = await Promise.all([
    searchedWords
      .include("savedByUsers", (saved) => saved.where({ userId, removedAt: null }).limit(1))
      .orderBy([(word) => word.text.asc(), (word) => word.id.asc()])
      .limit(query.limit)
      .offset(query.offset)
      .all(),
    searchedWords.aggregate((aggregate) => ({ total: aggregate.count() })),
  ]);

  const items = words.flatMap(({ savedByUsers, ...word }) => {
    const savedWord = savedByUsers[0];
    return savedWord ? [{ ...savedWord, word }] : [];
  });

  return {
    items,
    pagination: {
      limit: query.limit,
      offset: query.offset,
      total: total.total,
      hasMore: query.offset + items.length < total.total,
    },
  };
}

export async function removeWordFromInventory(userId: string, wordId: string) {
  const savedWord = await db.orm.public.UserWord.where({ userId, wordId, removedAt: null }).first();
  if (!savedWord) throw new AppError(404, "Word is not in your inventory");

  await db.orm.public.UserWord.where({ id: savedWord.id }).update({ removedAt: Temporal.Now.instant() });
  return { success: true };
}
