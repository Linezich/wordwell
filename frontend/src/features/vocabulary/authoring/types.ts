export const partsOfSpeech = ["NOUN", "VERB", "ADJECTIVE", "ADVERB", "OTHER"] as const;
export type QuestionType = "RECALL" | "MEANING_CHOICE" | "REVERSE_CHOICE";
export type Meaning = { id: string; partOfSpeech: string; meaning: string };
export type VocabularyQuestion = {
  id: string;
  type: QuestionType;
  definitionId: string | null;
  prompt: string;
  hint: string;
  explanation: string;
  enabled: boolean;
  options: Array<{ id: string; text: string }>;
  correctOptionId: string | null;
};
export type VocabularyContent = {
  text: string;
  languageId: string;
  level: string | null;
  pronunciation: { us: string; uk: string };
  imageUrl: string;
  imageAlt: string;
  definitions: Meaning[];
  translations: Array<{ languageId: string; text: string }>;
  examples: Array<{ sentence: string; translation: string }>;
  categoryIds: string[];
  questions: VocabularyQuestion[];
};
export type AuthoringDocument = {
  wordId: string;
  revisionId: string | null;
  revision: number;
  status: string;
  revisionStatus: string;
  content: VocabularyContent;
};
export type FieldErrors = Record<string, string>;
export const questionLabels: Record<QuestionType, string> = {
  RECALL: "Recall",
  MEANING_CHOICE: "Choose the meaning",
  REVERSE_CHOICE: "Choose the word",
};
export function normalizeIpa(value: string | undefined): string {
  const body = (value ?? "").trim().replace(/^\/+|\/+$/g, "").trim();
  return body ? `/${body}/` : "";
}
export function newQuestion(type: QuestionType, content: VocabularyContent): VocabularyQuestion {
  const options = type === "RECALL" ? [] : Array.from({ length: 4 }, (_, index) => ({ id: crypto.randomUUID(), text: index === 0 ? (type === "REVERSE_CHOICE" ? content.text : content.definitions[0]?.meaning ?? "") : "" }));
  return { id: crypto.randomUUID(), type, definitionId: content.definitions[0]?.id ?? null, prompt: "", hint: "", explanation: "", enabled: true, options, correctOptionId: options[0]?.id ?? null };
}
export function normalizeContent(content: VocabularyContent): VocabularyContent {
  return {
    ...content, text: content.text.trim(), level: content.level?.trim() || null,
    pronunciation: { us: normalizeIpa(content.pronunciation?.us), uk: normalizeIpa(content.pronunciation?.uk) },
    imageUrl: content.imageUrl?.trim() ?? "", imageAlt: content.imageAlt?.trim() ?? "",
    definitions: content.definitions.map((d) => ({ ...d, meaning: d.meaning.trim() })),
    translations: content.translations.map((t) => ({ ...t, text: t.text.trim() })),
    examples: content.examples.map((e) => ({ sentence: e.sentence.trim(), translation: e.translation.trim() })),
    categoryIds: [...new Set(content.categoryIds ?? [])],
    questions: content.questions.map((q) => ({ ...q, prompt: q.prompt.trim(), hint: q.hint.trim(), explanation: q.explanation.trim(), options: q.options.map((o) => ({ ...o, text: o.text.trim() })) })),
  };
}
export function validateContent(content: VocabularyContent, publish = false): FieldErrors {
  const errors: FieldErrors = {};
  if (!content.text.trim()) errors.text = "Enter a word or phrase.";
  if (!content.languageId) errors.languageId = "Choose a language.";
  if (content.imageUrl.trim()) {
    try { const url = new URL(content.imageUrl); if (url.protocol !== "https:" || url.username || url.password) errors.imageUrl = "Use a valid HTTPS image URL."; }
    catch { errors.imageUrl = "Enter a valid HTTPS image URL."; }
    if (!content.imageAlt.trim()) errors.imageAlt = "Add alt text for the image.";
  }
  if (!publish) return errors;
  if (!content.definitions.length) errors.definitions = "Add at least one meaning.";
  content.definitions.forEach((d, i) => {
    if (!d.meaning.trim()) errors[`definitions.${i}.meaning`] = "Enter a meaning.";
    if (!(partsOfSpeech as readonly string[]).includes(d.partOfSpeech)) errors[`definitions.${i}.partOfSpeech`] = "Choose a supported part of speech.";
  });
  content.translations.forEach((t, i) => { if (!t.text.trim()) errors[`translations.${i}.text`] = "Enter a translation or remove this row."; });
  content.examples.forEach((e, i) => { if (!e.sentence.trim()) errors[`examples.${i}.sentence`] = "Enter a sentence or remove this row."; });
  content.questions.forEach((q, i) => {
    if (!q.enabled) return;
    if (!content.definitions.some((d) => d.id === q.definitionId && d.meaning.trim())) errors[`questions.${i}.definitionId`] = "Choose a meaning.";
    if (q.type === "RECALL") return;
    if (q.options.length !== 4 || q.options.some((o) => !o.text.trim())) errors[`questions.${i}.options`] = "Fill in four answer options.";
    const keys = q.options.map((o) => o.text.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim());
    if (new Set(keys).size !== keys.length) errors[`questions.${i}.options`] = "Use four distinct answers.";
    if (!q.options.some((o) => o.id === q.correctOptionId)) errors[`questions.${i}.correctOptionId`] = "Select the correct answer.";
  });
  return errors;
}
