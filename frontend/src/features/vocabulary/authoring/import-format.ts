import type { QuestionType } from "./types";

export type ImportedDefinition = { meaning: string; partOfSpeech: string };
export type ImportedQuestion = {
  type: QuestionType | string;
  prompt: string;
  hint: string;
  explanation: string;
  options: string[];
  correctOptionIndex: number | null;
  definitionIndex: number;
};
export type ImportedCard = {
  sourceRow: number;
  text: string;
  definitions: ImportedDefinition[];
  translation: string;
  examples: string[];
  level: string;
  usIpa: string;
  ukIpa: string;
  imageUrl: string;
  imageAlt: string;
  questions: ImportedQuestion[];
  visibility: string;
  categories: string[];
};
export type ImportIssue = { sourceRow: number | null; message: string };
export type ParsedImport = { cards: ImportedCard[]; issues: ImportIssue[] };

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function plainText(value: string) {
  return value.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(?:p|div|li)\s*>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").trim();
}

function stringValue(...values: unknown[]): string {
  return values.find((value): value is string => typeof value === "string")?.trim() ?? "";
}

function normalizePartOfSpeech(value: string): string {
  const key = value.trim().toLowerCase().replace(/[^a-z]/g, "");
  if (key === "noun" || key === "n") return "NOUN";
  if (key === "verb" || key === "v") return "VERB";
  if (key === "adjective" || key === "adj") return "ADJECTIVE";
  if (key === "adverb" || key === "adv") return "ADVERB";
  return "OTHER";
}

function valuesFromExamples(value: unknown): string[] {
  if (typeof value === "string") return value.trim() ? [plainText(value)] : [];
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry === "string") return entry.trim() ? [plainText(entry)] : [];
    const item = record(entry);
    const sentence = stringValue(item?.sentence, item?.text, item?.example);
    return sentence ? [plainText(sentence)] : [];
  });
}

function definitionsFrom(value: Record<string, unknown>, fallbackMeaning: string, fallbackPos: string): ImportedDefinition[] {
  if (Array.isArray(value.definitions)) {
    const definitions = value.definitions.flatMap((entry) => {
      const item = record(entry);
      const meaning = stringValue(item?.meaning, item?.definition, item?.text);
      return meaning ? [{ meaning: plainText(meaning), partOfSpeech: normalizePartOfSpeech(stringValue(item?.partOfSpeech, item?.pos) || fallbackPos) }] : [];
    });
    if (definitions.length) return definitions;
  }
  const meaning = plainText(fallbackMeaning);
  return meaning ? [{ meaning, partOfSpeech: normalizePartOfSpeech(fallbackPos) }] : [];
}

function questionType(value: unknown): QuestionType | string {
  const key = typeof value === "string" ? value.trim().toLowerCase().replace(/[^a-z]/g, "") : "";
  if (["recall", "remember", "selfassessment"].includes(key)) return "RECALL";
  if (["meaningchoice", "choosemeaning", "multiplechoice", "mcq"].includes(key)) return "MEANING_CHOICE";
  if (["reversechoice", "chooseword", "wordchoice"].includes(key)) return "REVERSE_CHOICE";
  return typeof value === "string" ? value.trim() : "";
}

function optionsFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => typeof entry === "string" ? plainText(entry) : stringValue(record(entry)?.text, record(entry)?.value));
}

function categoriesFrom(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[;|]/) : [];
  return raw.flatMap((entry) => typeof entry === "string" && entry.trim() ? [plainText(entry)] : []);
}

function correctOptionIndex(question: Record<string, unknown>, options: string[]): number | null {
  if (typeof question.correctOptionIndex === "number" && Number.isInteger(question.correctOptionIndex)) return question.correctOptionIndex;
  const answer = question.correctOption ?? question.correctAnswer ?? question.answer;
  if (typeof answer === "number" && Number.isInteger(answer)) return answer - 1;
  if (typeof answer !== "string" || !answer.trim()) return null;
  const normalized = answer.trim().toLowerCase();
  const letter = normalized.match(/^(?:option\s*)?([a-d])$/);
  if (letter) return letter[1].charCodeAt(0) - 97;
  const number = normalized.match(/^(?:option\s*)?([1-4])$/);
  if (number) return Number(number[1]) - 1;
  return options.findIndex((option) => option.toLowerCase() === normalized);
}

function questionFrom(value: unknown): ImportedQuestion | null {
  const item = record(value);
  if (!item) return null;
  const options = optionsFrom(item.options ?? item.choices);
  const type = questionType(item.type ?? item.questionType ?? item.kind ?? (options.length ? "MEANING_CHOICE" : "RECALL"));
  return {
    type: type || "RECALL",
    prompt: plainText(stringValue(item.prompt, item.question, item.front)),
    hint: plainText(stringValue(item.hint)),
    explanation: plainText(stringValue(item.explanation, item.feedback)),
    options,
    correctOptionIndex: correctOptionIndex(item, options),
    definitionIndex: typeof item.definitionIndex === "number" && Number.isInteger(item.definitionIndex) ? item.definitionIndex : 0,
  };
}

function cardFromJson(value: unknown, sourceRow: number): ImportedCard | null {
  const outer = record(value);
  if (!outer) return null;
  const item = record(outer.content) ?? outer;
  const text = plainText(stringValue(item.text, item.word, item.front, item.term, item.question));
  const fallbackMeaning = stringValue(item.meaning, item.definition, item.back, item.answer);
  const fallbackPos = stringValue(item.partOfSpeech, item.pos);
  const pronunciation = record(item.pronunciation) ?? {};
  const translations = Array.isArray(item.translations) ? item.translations : [];
  const firstTranslation = record(translations[0]);
  const usIpa = stringValue(pronunciation.us, pronunciation.american, item.americanIPA, item.usIPA);
  const ukIpa = stringValue(pronunciation.uk, pronunciation.british, item.britishIPA, item.ukIPA);
  const visibility = stringValue(item.visibility, outer.visibility).toUpperCase();
  const categories = categoriesFrom(item.categories ?? outer.categories);
  const questions = Array.isArray(item.questions) ? item.questions.map(questionFrom).filter((question): question is ImportedQuestion => question !== null) : [];
  if (!questions.length && (item.questionType || item.optionA || item.optionB || item.optionC || item.optionD || item.option1 || item.option2 || item.option3 || item.option4 || Array.isArray(item.options))) {
    const inline = record(item) ?? {};
    const opts = Array.isArray(item.options) ? item.options : [item.optionA ?? item.option1, item.optionB ?? item.option2, item.optionC ?? item.option3, item.optionD ?? item.option4].map((option) => typeof option === "string" ? plainText(option) : "");
    questions.push(questionFrom({ ...inline, options: opts })!);
  }
  return {
    sourceRow,
    text,
    definitions: definitionsFrom(item, fallbackMeaning, fallbackPos),
    translation: plainText(stringValue(item.translation, firstTranslation?.text)),
    examples: valuesFromExamples(item.examples ?? item.example),
    level: stringValue(item.level, item.cefr),
    usIpa,
    ukIpa,
    imageUrl: stringValue(item.imageUrl, item.image, item.image_url),
    imageAlt: stringValue(item.imageAlt, item.alt, item.image_alt),
    questions,
    visibility,
    categories,
  };
}

export function parseJsonImport(source: string): ParsedImport {
  const value: unknown = JSON.parse(source.replace(/^\uFEFF/, ""));
  const root = record(value);
  const nestedContent = record(root?.content);
  let entries: unknown[] | null = null;
  if (Array.isArray(value)) entries = value;
  else if (root && Array.isArray(root.cards)) entries = root.cards;
  else if (root && Array.isArray(root.notes)) entries = root.notes;
  else if (root && Array.isArray(root.words)) entries = root.words;
  else if (root && ("text" in root || "word" in root || "front" in root)) entries = [root];
  else if (root && nestedContent && ("text" in nestedContent || "word" in nestedContent)) entries = [root];
  if (!entries) throw new Error("JSON must be an array of cards or an object with a cards array.");
  const cards: ImportedCard[] = [];
  const issues: ImportIssue[] = [];
  entries.forEach((entry, index) => {
    const card = cardFromJson(entry, index + 1);
    if (!card) issues.push({ sourceRow: index + 1, message: "This entry must be a JSON object." });
    else if (!card.text) issues.push({ sourceRow: card.sourceRow, message: "Card is missing a word/front field." });
    else if (!card.definitions.length) issues.push({ sourceRow: card.sourceRow, message: "Card is missing a meaning/back field." });
    else cards.push(card);
  });
  return { cards, issues };
}

function parseDelimited(source: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = source.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') { field += '"'; index += 1; }
      else if (character === '"') quoted = false;
      else field += character;
    } else if (character === '"' && field.length === 0) quoted = true;
    else if (character === delimiter) { row.push(field); field = ""; }
    else if (character === "\n" || character === "\r") {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      field = "";
    } else field += character;
  }
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  if (quoted) throw new Error("A quoted field was not closed. Check the CSV quotation marks.");
  return rows;
}

type Column = "text" | "meaning" | "partOfSpeech" | "translation" | "example" | "level" | "usIpa" | "ukIpa" | "imageUrl" | "imageAlt" | "questionType" | "prompt" | "hint" | "explanation" | "optionA" | "optionB" | "optionC" | "optionD" | "correctOption" | "visibility" | "categories";
const columns: Record<string, Column> = {
  front: "text", word: "text", term: "text", question: "text", text: "text",
  back: "meaning", meaning: "meaning", definition: "meaning", answer: "meaning",
  partofspeech: "partOfSpeech", pos: "partOfSpeech", translation: "translation", example: "example", sentence: "example",
  level: "level", cefr: "level", usipa: "usIpa", americanipa: "usIpa", uspronunciation: "usIpa", ukipa: "ukIpa", britishipa: "ukIpa", ukpronunciation: "ukIpa",
  questiontype: "questionType", prompt: "prompt", questionprompt: "prompt", hint: "hint", explanation: "explanation",
  optiona: "optionA", option1: "optionA", choicea: "optionA", choice1: "optionA", optionb: "optionB", option2: "optionB", choiceb: "optionB", choice2: "optionB",
  optionc: "optionC", option3: "optionC", choicec: "optionC", choice3: "optionC", optiond: "optionD", option4: "optionD", choiced: "optionD", choice4: "optionD",
  correctoption: "correctOption", correctanswer: "correctOption",
  image: "imageUrl", imageurl: "imageUrl", imagealt: "imageAlt", alt: "imageAlt",
  visibility: "visibility",
  categories: "categories", category: "categories", topics: "categories",
};

export function parseTabularImport(source: string): ParsedImport {
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);
  const separator = lines.find((line) => line.startsWith("#separator:"))?.slice("#separator:".length).trim().toLowerCase();
  const data = lines.filter((line) => !/^#(?:separator|html|tags column):/i.test(line)).join("\n");
  const firstLine = data.split(/\r?\n/).find((line) => line.trim()) ?? "";
  const delimiter = separator === "comma" ? "," : separator === "semicolon" ? ";" : separator === "tab" ? "\t" : firstLine.includes("\t") ? "\t" : ",";
  const rows = parseDelimited(data, delimiter);
  if (!rows.length) throw new Error("Paste or choose a non-empty TSV/CSV file.");
  const firstKeys = rows[0].map((cell) => cell.toLowerCase().replace(/[^a-z]/g, ""));
  const hasHeader = firstKeys.some((key) => columns[key] === "text") && firstKeys.some((key) => columns[key] === "meaning");
  const header = hasHeader ? firstKeys : [];
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const cards: ImportedCard[] = [];
  const issues: ImportIssue[] = [];
  dataRows.forEach((cells, index) => {
    const fields: Partial<Record<Column, string>> = {};
    if (hasHeader) header.forEach((name, cellIndex) => { if (columns[name]) fields[columns[name]] = cells[cellIndex] ?? ""; });
    else { fields.text = cells[0] ?? ""; fields.meaning = cells[1] ?? ""; }
    const text = plainText(fields.text ?? "");
    const meaning = plainText(fields.meaning ?? "");
    const sourceRow = index + (hasHeader ? 2 : 1);
    if (!text) issues.push({ sourceRow, message: "Row is missing its word/front value." });
    else if (!meaning) issues.push({ sourceRow, message: "Row is missing its meaning/back value." });
    else {
      const options = [fields.optionA, fields.optionB, fields.optionC, fields.optionD].map((option) => plainText(option ?? ""));
      const hasQuestionFields = Boolean(fields.questionType || fields.prompt || fields.hint || fields.explanation || fields.correctOption || options.some(Boolean));
      const questions: ImportedQuestion[] = [];
      if (hasQuestionFields) {
        const type = questionType(fields.questionType || (options.some(Boolean) ? "MEANING_CHOICE" : "RECALL"));
        const question: ImportedQuestion = { type, prompt: plainText(fields.prompt ?? ""), hint: plainText(fields.hint ?? ""), explanation: plainText(fields.explanation ?? ""), options, correctOptionIndex: null, definitionIndex: 0 };
        question.correctOptionIndex = correctOptionIndex({ correctOption: fields.correctOption }, options);
        questions.push(question);
      }
      cards.push({
        sourceRow, text, definitions: [{ meaning, partOfSpeech: normalizePartOfSpeech(fields.partOfSpeech ?? "") }],
        translation: plainText(fields.translation ?? ""), examples: fields.example?.trim() ? [plainText(fields.example)] : [],
        level: fields.level?.trim() ?? "", usIpa: fields.usIpa?.trim() ?? "", ukIpa: fields.ukIpa?.trim() ?? "", imageUrl: fields.imageUrl?.trim() ?? "", imageAlt: fields.imageAlt?.trim() ?? "", questions,
        visibility: (fields.visibility ?? "").trim().toUpperCase(),
        categories: categoriesFrom(fields.categories),
      });
    }
  });
  return { cards, issues };
}
