"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "../../../shared/api/http";
import { getAdminLanguages } from "../../administration/api";
import { createPersonalVocabularyCard, getPersonalVocabularyCards, getVocabularyCategories, type VocabularyCategory } from "./api";
import { normalizeIpa, type VocabularyContent } from "./types";
import { parseJsonImport, parseTabularImport, type ImportedCard, type ParsedImport } from "./import-format";

type Format = "json" | "tabular";
type Visibility = "PUBLIC" | "PRIVATE";
type Outcome = { status: "saved"; wordStatus: "PUBLISHED" | "SUBMITTED" | "PERSONAL" } | { status: "failed"; message: string };
const MAX_IMPORT = 100;
const SKIP_TRANSLATIONS = "__skip_translations__";
const exampleJson = `{
  "cards": [
    {
      "word": "orchard",
      "meaning": "A place where fruit trees are grown",
      "partOfSpeech": "noun",
      "example": "They walked through the apple orchard.",
      "translation": "باغ میوه",
      "level": "A2",
      "americanIPA": "/ˈɔːrtʃərd/",
      "britishIPA": "/ˈɔːtʃəd/",
      "visibility": "PUBLIC",
      "questions": [
        {
          "type": "MEANING_CHOICE",
          "prompt": "What is an orchard?",
          "options": ["A place where fruit trees grow", "A kind of tool", "A cooked dish", "A train station"],
          "correctOption": 1,
          "hint": "Think of apple trees.",
          "explanation": "An orchard is an area planted with fruit trees."
        },
        {
          "type": "REVERSE_CHOICE",
          "prompt": "A place where fruit trees grow",
          "options": ["orchard", "harbor", "workshop", "meadow"],
          "correctOption": "orchard"
        },
        { "type": "RECALL" }
      ]
    }
  ]
}`;

const fieldStyle = "min-h-11 w-full rounded-xl border border-[#d5e0d4] bg-white px-3 text-sm text-[#293f34] outline-none focus:border-[#648d6c] focus:ring-2 focus:ring-[#648d6c]/20";
const buttonStyle = "inline-flex min-h-11 items-center justify-center rounded-xl border border-[#cbdaca] bg-white px-4 text-sm font-semibold text-[#355641] transition-colors hover:bg-[#f1f6ef] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6b9475] disabled:cursor-not-allowed disabled:opacity-50";

function rowProblems(card: ImportedCard, knownCategories: Set<string>) {
  const problems: string[] = [];
  if (card.text.length > 100) problems.push("word is longer than 100 characters");
  if (card.definitions.length > 30) problems.push("more than 30 meanings");
  if (card.definitions.some((definition) => definition.meaning.length > 4000)) problems.push("a meaning is longer than 4,000 characters");
  if (card.examples.length > 50 || card.examples.some((example) => example.length > 4000)) problems.push("example text exceeds the card limits");
  if (card.translation.length > 2000) problems.push("translation is longer than 2,000 characters");
  if (card.level.length > 20) problems.push("level is longer than 20 characters");
  if (card.usIpa.length > 100 || card.ukIpa.length > 100) problems.push("pronunciation is longer than 100 characters");
  if (card.visibility && card.visibility !== "PUBLIC" && card.visibility !== "PRIVATE") problems.push("visibility must be PUBLIC or PRIVATE");
  if (card.categories.length > 20) problems.push("more than 20 categories");
  const normalizedCategories = card.categories.map((name) => name.normalize("NFKC").trim().toLocaleLowerCase());
  if (new Set(normalizedCategories).size !== normalizedCategories.length) problems.push("the same category is listed more than once");
  const unknownCategories = card.categories.filter((name) => !knownCategories.has(name.normalize("NFKC").trim().toLocaleLowerCase()));
  if (unknownCategories.length) problems.push(`unknown categories: ${unknownCategories.join(", ")}`);
  if (card.questions.length > 50) problems.push("more than 50 practice questions");
  card.questions.forEach((question, index) => {
    const number = index + 1;
    if (!["RECALL", "MEANING_CHOICE", "REVERSE_CHOICE"].includes(question.type)) problems.push(`question ${number} has an unsupported type`);
    if (question.definitionIndex < 0 || question.definitionIndex >= card.definitions.length) problems.push(`question ${number} refers to a missing meaning`);
    if (question.prompt.length > 4000 || question.hint.length > 2000 || question.explanation.length > 4000) problems.push(`question ${number} text exceeds the card limits`);
    if (question.type !== "RECALL") {
      if (question.options.length !== 4 || question.options.some((option) => !option.trim())) problems.push(`question ${number} needs four answer options`);
      const normalized = question.options.map((option) => option.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim());
      if (new Set(normalized).size !== normalized.length) problems.push(`question ${number} needs four different answer options`);
      if (question.options.some((option) => option.length > 2000)) problems.push(`question ${number} has an option longer than 2,000 characters`);
      if (question.correctOptionIndex === null || question.correctOptionIndex < 0 || question.correctOptionIndex > 3) problems.push(`question ${number} needs a correct answer`);
    }
  });
  return problems;
}

function buildContent(card: ImportedCard, languageId: string, translationLanguageId: string, categories: VocabularyCategory[]): VocabularyContent {
  const definitions = card.definitions.map((definition) => ({ id: crypto.randomUUID(), ...definition }));
  const categoryByName = new Map(categories.map((category) => [category.name.normalize("NFKC").trim().toLocaleLowerCase(), category.id]));
  return {
    text: card.text,
    languageId,
    level: card.level || null,
    pronunciation: { us: normalizeIpa(card.usIpa), uk: normalizeIpa(card.ukIpa) },
    imageUrl: card.imageUrl,
    imageAlt: card.imageAlt,
    definitions,
    translations: card.translation && translationLanguageId && translationLanguageId !== SKIP_TRANSLATIONS ? [{ languageId: translationLanguageId, text: card.translation }] : [],
    examples: card.examples.map((sentence) => ({ sentence, translation: "" })),
    categoryIds: card.categories.flatMap((name) => {
      const id = categoryByName.get(name.normalize("NFKC").trim().toLocaleLowerCase());
      return id ? [id] : [];
    }),
    questions: card.questions.map((question) => {
      const options = question.options.map((text) => ({ id: crypto.randomUUID(), text }));
      return {
        id: crypto.randomUUID(),
        type: question.type as VocabularyContent["questions"][number]["type"],
        definitionId: definitions[question.definitionIndex]?.id ?? definitions[0]?.id ?? null,
        prompt: question.prompt,
        hint: question.hint,
        explanation: question.explanation,
        enabled: true,
        options,
        correctOptionId: question.correctOptionIndex === null ? null : options[question.correctOptionIndex]?.id ?? null,
      };
    }),
  };
}

export function VocabularyImporter() {
  const queryClient = useQueryClient();
  const languages = useQuery({ queryKey: ["vocabulary-editor-languages"], queryFn: ({ signal }) => getAdminLanguages(signal) });
  const categories = useQuery({ queryKey: ["vocabulary-categories"], queryFn: ({ signal }) => getVocabularyCategories(signal) });
  const existingCards = useQuery({ queryKey: ["personal-vocabulary"], queryFn: ({ signal }) => getPersonalVocabularyCards(signal) });
  const [format, setFormat] = useState<Format>("json");
  const [source, setSource] = useState("");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [parseError, setParseError] = useState("");
  const [languageId, setLanguageId] = useState("");
  const [translationLanguageId, setTranslationLanguageId] = useState("");
  const [defaultVisibility, setDefaultVisibility] = useState<Visibility>("PUBLIC");
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [resultMessage, setResultMessage] = useState("");

  useEffect(() => {
    if (!languageId && languages.data?.length) {
      setLanguageId(languages.data.find((language) => language.code.toLowerCase() === "en")?.id ?? languages.data[0].id);
    }
  }, [languageId, languages.data]);

  const categoryList = categories.data?.items ?? [];
  const categoryNames = useMemo(() => new Set(categoryList.map((category) => category.name.normalize("NFKC").trim().toLocaleLowerCase())), [categoryList]);
  const validCards = useMemo(() => parsed?.cards.filter((card) => rowProblems(card, categoryNames).length === 0) ?? [], [parsed, categoryNames]);
  const importableCards = validCards.filter((card) => !outcomes[card.sourceRow]);
  const failedCards = validCards.filter((card) => outcomes[card.sourceRow]?.status === "failed");
  const hasTranslations = validCards.some((card) => card.translation.trim());
  const existingWords = useMemo(() => new Set((existingCards.data?.items ?? []).map((word) => word.text.trim().toLocaleLowerCase())), [existingCards.data]);
  const duplicateCount = validCards.filter((card) => outcomes[card.sourceRow]?.status !== "saved" && existingWords.has(card.text.toLocaleLowerCase())).length;
  const overLimit = (parsed?.cards.length ?? 0) > MAX_IMPORT;

  function clearResultState() {
    setOutcomes({});
    setResultMessage("");
    setProgress({ done: 0, total: 0 });
  }

  function parseSource() {
    setParseError("");
    setParsed(null);
    clearResultState();
    if (!source.trim()) { setParseError("Paste JSON or a tabular export first."); return; }
    if (source.length > 2_000_000) { setParseError("This import is over 2 MB. Split it into smaller batches."); return; }
    try {
      const result = format === "json" ? parseJsonImport(source) : parseTabularImport(source);
      setParsed(result);
      if (!result.cards.length) setParseError("No usable cards were found. Each row needs a word/front and a meaning/back.");
    } catch (cause) {
      setParseError(cause instanceof Error ? cause.message : "Couldn’t read this import.");
    }
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 2_000_000) { setParseError("Choose a file smaller than 2 MB and import larger collections in batches."); return; }
    const extension = file.name.toLowerCase().split(".").pop();
    setFormat(extension === "json" ? "json" : "tabular");
    setFileName(file.name);
    try {
      setSource(await file.text());
    } catch {
      setParseError("Couldn’t read this file. Try another file or paste its contents.");
      return;
    }
    setParsed(null);
    setParseError("");
    clearResultState();
  }

  async function runImport(cardsToSave: ImportedCard[]) {
    if (!languageId || busy || !cardsToSave.length) return;
    if (cardsToSave.some((card) => card.translation.trim()) && !translationLanguageId) return;
    setBusy(true);
    setProgress({ done: 0, total: cardsToSave.length });
    setResultMessage("");
    let saved = 0;
    let failed = 0;
    let published = 0;
    let submitted = 0;
    let privateCount = 0;
    for (let index = 0; index < cardsToSave.length; index += 1) {
      const card = cardsToSave[index];
      try {
        const result = await createPersonalVocabularyCard(buildContent(card, languageId, translationLanguageId, categoryList), (card.visibility || defaultVisibility) as Visibility);
        const wordStatus = result.status as "PUBLISHED" | "SUBMITTED" | "PERSONAL";
        if (wordStatus === "PUBLISHED") published += 1;
        else if (wordStatus === "SUBMITTED") submitted += 1;
        else privateCount += 1;
        setOutcomes((current) => ({ ...current, [card.sourceRow]: { status: "saved", wordStatus } }));
        saved += 1;
      } catch (cause) {
        setOutcomes((current) => ({ ...current, [card.sourceRow]: { status: "failed", message: errorMessage(cause) } }));
        failed += 1;
      }
      setProgress({ done: index + 1, total: cardsToSave.length });
    }
    setBusy(false);
    setResultMessage(`${saved} card${saved === 1 ? "" : "s"} imported: ${published} public now, ${submitted} sent for review, ${privateCount} private${failed ? `; ${failed} failed. Check your collection before importing those rows again, since a request may have saved before its response was lost` : ""}.`);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["personal-vocabulary"] }),
      queryClient.invalidateQueries({ queryKey: ["inventory"] }),
      queryClient.invalidateQueries({ queryKey: ["knowledge-map"] }),
      queryClient.invalidateQueries({ queryKey: ["administration"] }),
    ]);
  }

  function loadExample() {
    setFormat("json");
    setFileName("");
    setSource(exampleJson);
    setParsed(null);
    setParseError("");
    clearResultState();
  }

  const canImport = !!parsed && importableCards.length > 0 && !overLimit && !!languageId && (!hasTranslations || !!translationLanguageId) && !busy;
  const hasSavedCards = validCards.some((card) => outcomes[card.sourceRow]?.status === "saved");

  return <main className="mx-auto grid w-full max-w-6xl min-w-0 gap-6 px-4 pb-6 text-[#293f34] sm:px-8 sm:pb-8">
    <nav aria-label="Page navigation" className="sticky top-0 z-20 -mx-4 flex items-center justify-between border-b border-[#dce5d9] bg-[#f3f6ef]/95 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
      <Link href="/app/today" aria-label="Back to the learning space home" className={`${buttonStyle} min-h-10`}>← Home</Link>
      <span className="text-xs font-medium text-[#748477]">Vocabulary tools</span>
    </nav>
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-bold tracking-[.14em] text-[#748477]">YOUR VOCABULARY</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Import cards</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#647465]">Import flashcards as JSON or Anki-style TSV/CSV. New cards default to public; publishers can publish immediately, while other accounts send them to review.</p>
      </div>
      <Link href="/app/vocabulary/personal/new" className={buttonStyle}>Create a card instead</Link>
    </header>

    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,.8fr)]">
      <section className="grid min-w-0 gap-4 rounded-2xl border border-[#dce5d9] bg-white p-4 sm:p-6" aria-labelledby="source-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 id="source-heading" className="text-lg font-semibold">Source file or pasted data</h2><p className="mt-1 text-sm leading-5 text-[#647465]">Choose a format, paste the export, or load a file.</p></div>
          <div className="flex gap-1 rounded-xl bg-[#edf2e9] p-1" role="group" aria-label="Import format">
            {([["json", "JSON"], ["tabular", "Anki TSV / CSV"]] as const).map(([value, label]) => <button key={value} type="button" disabled={busy} onClick={() => { setFormat(value); setParsed(null); setParseError(""); clearResultState(); }} aria-pressed={format === value} className={`min-h-10 rounded-lg px-3 text-sm font-medium disabled:opacity-50 ${format === value ? "bg-white text-[#293f34] shadow-sm" : "text-[#647465] hover:text-[#293f34]"}`}>{label}</button>)}
          </div>
        </div>

        <label className="grid gap-2 text-sm font-medium" htmlFor="import-file">Choose a file <span className="font-normal text-[#748477]">JSON, TSV, CSV, or Anki text export</span></label>
        <input id="import-file" type="file" disabled={busy} accept=".json,.tsv,.csv,.txt,application/json,text/csv,text/tab-separated-values" onChange={(event) => void readFile(event.currentTarget.files?.[0])} className="block w-full min-w-0 text-sm text-[#536755] file:mr-3 file:min-h-10 file:rounded-lg file:border file:border-[#cbdaca] file:bg-[#f7f9f5] file:px-3 file:font-medium file:text-[#355641]" />
        {fileName ? <p className="-mt-2 text-xs text-[#748477]">Loaded {fileName}</p> : null}
        <label htmlFor="import-source" className="text-sm font-medium">{format === "json" ? "JSON data" : "Tab-separated or comma-separated data"}</label>
        <textarea id="import-source" disabled={busy} value={source} onChange={(event) => { setSource(event.target.value); setFileName(""); setParsed(null); setParseError(""); clearResultState(); }} rows={format === "json" ? 15 : 12} spellCheck={false} placeholder={format === "json" ? '[{"word":"orchard","meaning":"A place where fruit trees grow"}]' : "Front\tBack\norchard\tA place where fruit trees grow"} className="min-h-64 w-full min-w-0 resize-y rounded-xl border border-[#d5e0d4] bg-[#fcfdfb] p-3 font-mono text-xs leading-5 text-[#293f34] outline-none focus:border-[#648d6c] focus:ring-2 focus:ring-[#648d6c]/20 disabled:opacity-60" />
        {format === "json" ? <details className="rounded-xl bg-[#f5f7f2] px-4 py-3"><summary className="cursor-pointer text-sm font-medium text-[#4f6654]">Show the JSON format and question options</summary><p className="mt-3 text-xs leading-5 text-[#536755]">Each card defaults to public. Set <code>visibility</code> to <code>PRIVATE</code> for a private card. Add <code>categories</code> as an array of existing category names; create categories first from <Link href="/app/vocabulary/categories" className="font-semibold underline">Manage categories</Link>. Add a <code>questions</code> array to customize practice: use <code>MEANING_CHOICE</code> for four meanings, <code>REVERSE_CHOICE</code> for four words, or <code>RECALL</code> for self-assessment. Choice questions need four distinct options and a correct answer. <code>correctOption</code> is 1–4 or the exact answer text.</p><pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words text-xs leading-5 text-[#536755]">{exampleJson}</pre><button type="button" onClick={loadExample} className="mt-3 text-sm font-semibold text-[#356447] underline underline-offset-2">Load this example</button></details> : <p className="text-xs leading-5 text-[#748477]">Use two columns without a header (front, back), or add headers for Example, Translation, Level, Part of speech, US IPA, UK IPA, Visibility, and Categories. Use existing category names separated by <code>;</code> or <code>|</code>. Create categories first from <Link href="/app/vocabulary/categories" className="font-semibold underline">Manage categories</Link>. Set Visibility to PUBLIC or PRIVATE. To add one question to a row, include Question type, Prompt, Option A–D, and Correct option. Types: RECALL, MEANING_CHOICE, or REVERSE_CHOICE. Correct option accepts A–D, 1–4, or exact answer text. JSON supports several questions per card. Anki package files (.apkg) need to be exported as text first.</p>}
        {parseError ? <p role="alert" className="rounded-lg bg-[#fbece8] p-3 text-sm text-[#8d3d34]">{parseError}</p> : null}
        <button type="button" disabled={busy} onClick={parseSource} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#356447] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#284f37] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6b9475] disabled:opacity-50 sm:w-auto">Preview import</button>
      </section>

      <aside className="grid min-w-0 gap-4">
        <section className="grid gap-4 rounded-2xl border border-[#dce5d9] bg-white p-4 sm:p-5" aria-labelledby="settings-heading">
          <div><h2 id="settings-heading" className="text-lg font-semibold">Card settings</h2><p className="mt-1 text-sm leading-5 text-[#647465]">Choose the languages for imported words and translations.</p></div>
          {languages.error ? <p role="alert" className="text-sm text-[#9b3b35]">{errorMessage(languages.error)} <button type="button" onClick={() => void languages.refetch()} className="font-semibold underline">Retry</button></p> : null}
          {categories.error ? <p role="alert" className="text-sm text-[#9b3b35]">Category names could not be loaded. <button type="button" onClick={() => void categories.refetch()} className="font-semibold underline">Retry</button></p> : null}
          <p className="-mt-2 text-xs leading-5 text-[#748477]">Categories are matched by name and must already exist. <Link href="/app/vocabulary/categories" className="font-semibold underline">Manage categories</Link>.</p>
          <label className="grid gap-2 text-sm font-medium">Word language<select className={fieldStyle} value={languageId} onChange={(event) => setLanguageId(event.target.value)} disabled={busy || !languages.data?.length}><option value="">{languages.isPending ? "Loading languages…" : "Choose a language"}</option>{languages.data?.map((language) => <option key={language.id} value={language.id}>{language.name} ({language.code})</option>)}</select></label>
          <label className="grid gap-2 text-sm font-medium">Default visibility<select className={fieldStyle} value={defaultVisibility} onChange={(event) => setDefaultVisibility(event.target.value as Visibility)} disabled={busy}><option value="PUBLIC">Public</option><option value="PRIVATE">Private</option></select><span className="-mt-1 text-xs font-normal leading-5 text-[#748477]">JSON cards can override this with their own <code>visibility</code> value. Public cards publish now for publishers and enter review for other accounts.</span></label>
          <label className="grid gap-2 text-sm font-medium">Save translations as <span className="font-normal text-[#748477]">Choose the language used by your translation column, or explicitly ignore those fields.</span><select className={fieldStyle} value={translationLanguageId} onChange={(event) => setTranslationLanguageId(event.target.value)} disabled={busy}><option value="">{hasTranslations ? "Choose a language" : "No translations detected"}</option><option value={SKIP_TRANSLATIONS}>Ignore imported translations</option>{languages.data?.map((language) => <option key={language.id} value={language.id}>{language.name} ({language.code})</option>)}</select></label>
          <p className="-mt-2 text-xs leading-5 text-[#748477]">Only languages configured for this app are listed. Ask an administrator to add one that is missing.</p>
          {hasTranslations && !translationLanguageId ? <p role="alert" className="text-xs leading-5 text-[#9b3b35]">Your import has translations. Choose their language or select “Ignore imported translations.”</p> : null}
          {existingCards.error ? <p className="text-xs text-[#748477]">Existing cards could not be checked for duplicates.</p> : null}
          {duplicateCount ? <p className="rounded-lg bg-[#f5f7f2] p-3 text-xs leading-5 text-[#647465]">{duplicateCount} imported word{duplicateCount === 1 ? "" : "s"} already appear in your collection. They will still import as separate cards.</p> : null}
          <p className="border-t border-[#e5ebe2] pt-3 text-xs leading-5 text-[#748477]">Cards save one by one, up to {MAX_IMPORT} per batch. Successful cards stay saved if another row fails.</p>
        </section>

        {parsed ? <section className="grid gap-4 rounded-2xl border border-[#dce5d9] bg-white p-4 sm:p-5" aria-labelledby="preview-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><div><h2 id="preview-heading" className="text-lg font-semibold">Preview</h2><p className="mt-1 text-sm text-[#647465]">{validCards.length} usable · {parsed.issues.length + parsed.cards.length - validCards.length} skipped</p></div>{parsed.cards.length > 0 ? <span className="text-xs text-[#748477]">Maximum {MAX_IMPORT}</span> : null}</div>
          {overLimit ? <p role="alert" className="rounded-lg bg-[#fbece8] p-3 text-sm text-[#8d3d34]">This import has {parsed.cards.length} cards. Split it into batches of {MAX_IMPORT} or fewer.</p> : null}
          {parsed.issues.length || parsed.cards.some((card) => rowProblems(card, categoryNames).length) ? <div className="max-h-32 overflow-y-auto rounded-lg bg-[#f5f7f2] p-3 text-xs leading-5 text-[#647465]">{parsed.issues.map((issue, index) => <p key={`issue-${index}`}>{issue.sourceRow ? `Row ${issue.sourceRow}: ` : ""}{issue.message}</p>)}{parsed.cards.filter((card) => rowProblems(card, categoryNames).length).map((card) => <p key={`problem-${card.sourceRow}`}>Row {card.sourceRow}: {rowProblems(card, categoryNames).join(", ")}.</p>)}</div> : null}
          <div className="grid max-h-72 gap-0 overflow-y-auto rounded-xl border border-[#e1e9df]">
            {parsed.cards.slice(0, 20).map((card) => {
              const problem = rowProblems(card, categoryNames).join(", ");
              const outcome = outcomes[card.sourceRow];
              return <div key={`${card.sourceRow}-${card.text}`} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b border-[#e8eee6] px-3 py-2.5 last:border-0">
                <div className="min-w-0"><p className="truncate text-sm font-medium">{card.text || "Untitled card"}</p><p className="truncate text-xs text-[#748477]">{card.definitions.map((definition) => definition.meaning).join(" · ") || "Missing meaning"}{card.questions.length ? ` · ${card.questions.length} question${card.questions.length === 1 ? "" : "s"}` : ""}{card.categories.length ? ` · ${card.categories.join(", ")}` : ""} · {(card.visibility || defaultVisibility) === "PRIVATE" ? "Private" : "Public by default"}</p></div>
                <span className={`self-center text-xs ${outcome?.status === "saved" ? "text-[#357458]" : outcome?.status === "failed" || problem ? "text-[#9b3b35]" : "text-[#748477]"}`}>{outcome?.status === "saved" ? outcome.wordStatus === "PUBLISHED" ? "Public" : outcome.wordStatus === "SUBMITTED" ? "In review" : "Private" : outcome?.status === "failed" ? "Failed" : problem ? "Skipped" : `Row ${card.sourceRow}`}</span>
                {outcome?.status === "failed" ? <p className="col-span-2 break-words text-xs text-[#9b3b35]">{outcome.message}</p> : null}
              </div>;
            })}
            {parsed.cards.length > 20 ? <p className="px-3 py-2 text-xs text-[#748477]">Showing 20 of {parsed.cards.length} cards.</p> : null}
          </div>
          {failedCards.length ? <details className="rounded-lg bg-[#fbece8] px-3 py-2.5"><summary className="cursor-pointer text-sm font-medium text-[#8d3d34]">Show {failedCards.length} failed card{failedCards.length === 1 ? "" : "s"}</summary><div className="mt-2 grid gap-2 text-xs leading-5 text-[#8d3d34]">{failedCards.map((card) => <p key={`failed-${card.sourceRow}`}><strong>Row {card.sourceRow} · {card.text}:</strong> {outcomes[card.sourceRow]?.status === "failed" ? outcomes[card.sourceRow].message : "Import failed."}</p>)}</div></details> : null}
          {progress.total ? <div className="grid gap-1" role="status"><p className="text-xs text-[#647465]">{busy ? "Saving" : "Processed"} {progress.done} of {progress.total}</p><div className="h-1.5 overflow-hidden rounded-full bg-[#e5ebe2]"><div className="h-full bg-[#648d6c] transition-[width]" style={{ width: `${progress.total ? progress.done / progress.total * 100 : 0}%` }} /></div></div> : null}
          {resultMessage ? <p role="status" className="rounded-lg bg-[#edf4e9] p-3 text-sm text-[#355641]">{resultMessage}</p> : null}
          {parsed.issues.length ? <p className="text-xs text-[#748477]">Rows with missing words or meanings are skipped. You can fix the source and preview it again.</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!canImport} onClick={() => void runImport(importableCards)} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[#356447] px-4 text-sm font-semibold text-white hover:bg-[#284f37] disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Importing…" : !importableCards.length && failedCards.length ? "Check failed rows" : hasSavedCards ? `Import remaining ${importableCards.length}` : `Import ${validCards.length} card${validCards.length === 1 ? "" : "s"}`}</button>
          </div>
          {parsed.cards.length > MAX_IMPORT ? null : parsed.cards.length - validCards.length + parsed.issues.length > 0 ? <p className="text-xs text-[#748477]">Only {validCards.length} valid cards can be imported. Invalid rows are excluded.</p> : null}
        </section> : null}
      </aside>
    </div>
  </main>;
}
