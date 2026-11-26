import { db } from "../../prisma/db.ts";
import { WordStatus } from "./vocabulary.types.ts";
import { and, or } from "@prisma/orm-postgres/orm-client";

/** Learner-facing word queries never include archived content, including for publishers. */
export function visibleVocabularyWords(includeDrafts: boolean, userId?: string) {
  const shared = db.orm.public.Word
    .where((word) => word.status.neq(WordStatus.ARCHIVED))
    .where((word) => word.status.neq(WordStatus.PERSONAL))
    .where((word) => word.status.neq(WordStatus.SUBMITTED));
  if (includeDrafts) {
    if (!userId) return shared;
    return db.orm.public.Word.where((word) => and(
      word.status.neq(WordStatus.ARCHIVED),
      or(
        and(word.status.neq(WordStatus.PERSONAL), word.status.neq(WordStatus.SUBMITTED)),
        and(or(word.status.eq(WordStatus.PERSONAL), word.status.eq(WordStatus.SUBMITTED)), word.createdById.eq(userId)),
      ),
    ));
  }
  if (!userId) return shared.where({ status: WordStatus.PUBLISHED });

  return db.orm.public.Word.where((word) => and(
    word.status.neq(WordStatus.ARCHIVED),
    or(
      word.status.eq(WordStatus.PUBLISHED),
      and(or(word.status.eq(WordStatus.PERSONAL), word.status.eq(WordStatus.SUBMITTED)), word.createdById.eq(userId)),
    ),
  ));
}
