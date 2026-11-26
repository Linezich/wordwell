import { db } from "../../prisma/db";

type TestLanguageInput = {
  code: string;
  name: string;
};

export async function createTestLanguage(
  {
    code,
    name,
  }: TestLanguageInput = {
    code: "en",
    name: "English",
  },
) {
  return db.orm.public.Language.upsert({
    create: {
      code,
      name,
    },

    // Preserve existing language data.
    update: {},

    conflictOn: {
      code,
    },
  });
}