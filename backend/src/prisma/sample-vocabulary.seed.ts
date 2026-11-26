import { connectDatabase, db } from "./db.ts";

const sampleWords = [
  { text: "apple", level: "A1", partOfSpeech: "NOUN", meaning: "A round fruit with firm white flesh and red, green, or yellow skin.", example: "I eat an apple after lunch." },
  { text: "book", level: "A1", partOfSpeech: "NOUN", meaning: "A set of printed pages joined together and covered, used for reading.", example: "She is reading a book about animals." },
  { text: "chair", level: "A1", partOfSpeech: "NOUN", meaning: "A seat for one person, usually with a back and four legs.", example: "Please sit on this chair." },
  { text: "water", level: "A1", partOfSpeech: "NOUN", meaning: "A clear liquid that people drink and that is found in rivers, lakes, and rain.", example: "Could I have a glass of water?" },
  { text: "window", level: "A1", partOfSpeech: "NOUN", meaning: "An opening in a wall or vehicle, usually covered with glass, that lets in light.", example: "The window is open because the room is warm." },
  { text: "garden", level: "A1", partOfSpeech: "NOUN", meaning: "A piece of land where flowers, vegetables, or other plants are grown.", example: "They grow tomatoes in their garden." },
  { text: "borrow", level: "A2", partOfSpeech: "VERB", meaning: "To take and use something that belongs to another person and return it later.", example: "May I borrow your pen for a minute?" },
  { text: "careful", level: "A2", partOfSpeech: "ADJECTIVE", meaning: "Giving attention to avoid mistakes, danger, or damage.", example: "Be careful when you cross the street." },
  { text: "decide", level: "A2", partOfSpeech: "VERB", meaning: "To choose something after thinking about the possibilities.", example: "We need to decide where to eat." },
  { text: "improve", level: "A2", partOfSpeech: "VERB", meaning: "To become better, or to make something better.", example: "She practises every day to improve her English." },
  { text: "journey", level: "A2", partOfSpeech: "NOUN", meaning: "The act of travelling from one place to another, especially over a long distance.", example: "Their journey by train took three hours." },
  { text: "quiet", level: "A2", partOfSpeech: "ADJECTIVE", meaning: "Making very little noise, or having very little activity.", example: "I like to study in a quiet room." },
] as const;

/**
 * Adds a small, repeatable learning catalog for local demos. Existing words
 * are left untouched; the regular role/permission seed remains unchanged.
 */
export async function seedSampleVocabulary(): Promise<{ created: number; skipped: number }> {
  await connectDatabase();

  const english = await db.orm.public.Language.upsert({
    create: { code: "en", name: "English" },
    update: {},
    conflictOn: { code: "en" },
  });

  let created = 0;
  let skipped = 0;

  for (const sample of sampleWords) {
    const wasCreated = await db.transaction(async (tx) => {
      const existing = await tx.orm.public.Word
        .where({ text: sample.text, languageId: english.id })
        .first();
      if (existing) return false;

      const word = await tx.orm.public.Word.create({
        text: sample.text,
        languageId: english.id,
        level: sample.level,
        status: "PUBLISHED",
      });
      await tx.orm.public.Definition.create({
        wordId: word.id,
        partOfSpeech: sample.partOfSpeech,
        meaning: sample.meaning,
      });
      await tx.orm.public.ExampleSentence.create({
        wordId: word.id,
        sentence: sample.example,
      });
      return true;
    });

    if (wasCreated) created += 1;
    else skipped += 1;
  }

  return { created, skipped };
}
