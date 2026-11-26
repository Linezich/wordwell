"use client";

import { useEffect, useRef, useState } from "react";
import { errorMessage, isAborted } from "../../../shared/api/http";
import { getCatalog, getWordDetail } from "../../vocabulary/api";
import type { Word } from "../../vocabulary/types";
import { getAuthoredQuestions, checkAuthoredAnswer, type LearnerQuestion, type CheckedAnswer } from "../../vocabulary/authoring/api";
import { recordRecognition } from "../api";
import type { RecognitionPayload } from "../types";
import { createSecureUuidV4 } from "../recall-attempt";
import { PracticeButton, PracticeCard } from "./practice-ui";

type Choice = { wordId: string; meaning: string };
const isPlaceholderWord = (text: string) => /^word-[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(text);

function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}
async function buildChoices(word: Word, signal: AbortSignal): Promise<Choice[]> {
  if (isPlaceholderWord(word.text)) {
    throw new Error("This saved card still has a placeholder label. Update it with a real word and definition first.");
  }
  const target = await getWordDetail(word.id, signal);
  const correctMeaning = target.definitions.find((definition) => definition.meaning.trim())?.meaning.trim();
  if (!correctMeaning) throw new Error("This word has no definition yet. Add one before practising it as a quiz.");

  const catalog = (await getCatalog("", 0, signal, 100)).items;
  const candidates = shuffled(catalog.filter((candidate) =>
    candidate.id !== word.id && !isPlaceholderWord(candidate.text) &&
    (!target.languageId || !candidate.languageId || candidate.languageId === target.languageId),
  )).slice(0, 12);
  const results = await Promise.allSettled(candidates.map((candidate) => getWordDetail(candidate.id, signal)));
  const targetKey = correctMeaning.toLocaleLowerCase();
  const distractors: Choice[] = [];
  const seenMeanings = new Set([targetKey]);

  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    const detail = result.value;
    const meaning = detail.definitions.find((definition) => definition.meaning.trim())?.meaning.trim();
    if (!meaning || seenMeanings.has(meaning.toLocaleLowerCase())) continue;
    seenMeanings.add(meaning.toLocaleLowerCase());
    distractors.push({ wordId: detail.id, meaning });
    if (distractors.length === 3) break;
  }

  if (distractors.length < 3) {
    throw new Error("Add at least four published words with definitions to build a four-choice quiz.");
  }
  return shuffled([{ wordId: word.id, meaning: correctMeaning }, ...distractors]);
}

export function MultipleChoicePractice({
  word,
  onSaved,
  onNextRound,
  onNextWord,
  onUnavailable,
  onAvailabilityChange,
}: {
  word: Word | null;
  onSaved: () => void;
  onNextRound: () => void;
  onNextWord?: () => void;
  onUnavailable: () => void;
  onAvailabilityChange: (availability: "available" | "unavailable" | "error") => void;
}) {
  const [loadVersion, setLoadVersion] = useState(0);
  const [authored, setAuthored] = useState<{ revisionId: string; question: LearnerQuestion } | null>(null);
  const [checked, setChecked] = useState<CheckedAnswer | null>(null);
  const [attemptKey, setAttemptKey] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [pronunciation, setPronunciation] = useState<{ us: string; uk: string }>({ us: "", uk: "" });
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!word);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState<RecognitionPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!word) return;
    const controller = new AbortController();
    setChoices([]); setSelected(null); setAuthored(null); setChecked(null); setAttemptKey(null); setPronunciation({ us: "", uk: "" });
    setLoading(true); setError(null); setSaved(false); setPending(null);
    async function load() {
      const [authoredSet, detail] = await Promise.all([
        getAuthoredQuestions(word!.id, controller.signal),
        getWordDetail(word!.id, controller.signal).catch(() => null),
      ]);
      if (controller.signal.aborted) return;
      setPronunciation(detail?.pronunciation ?? { us: "", uk: "" });
      const available = authoredSet.questions.filter((q) => {
        if (q.type === "RECALL") return false;
        const options = q.options.filter((option) => option.text.trim());
        return options.length === 4 && new Set(options.map((option) => option.text.trim().toLocaleLowerCase())).size === 4;
      });
      if (authoredSet.revisionId && available.length) {
        const question = available[Math.floor(Math.random() * available.length)];
        setAuthored({ revisionId: authoredSet.revisionId, question });
        return question.options.map((option) => ({ wordId: option.id, meaning: option.text }));
      }
      return buildChoices(word!, controller.signal);
    }
    void load()
      .then((value) => {
        if (!controller.signal.aborted && value) {
          setChoices(value);
          onAvailabilityChange("available");
        }
      })
      .catch((cause: unknown) => {
        if (!isAborted(cause)) {
          const message = errorMessage(cause);
          setError(message);
          if (/placeholder label|no definition|at least four published words/i.test(message)) {
            onAvailabilityChange("unavailable");
            onUnavailable();
          } else {
            onAvailabilityChange("error");
          }
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [word, onUnavailable, onAvailabilityChange, loadVersion]);

  async function submit() {
    if (!word || !selected || inFlight.current || saved) return;
    inFlight.current = true; setBusy(true); setError(null);
    try {
      if (authored) {
        const key = attemptKey ?? createSecureUuidV4();
        setAttemptKey(key);
        const result = await checkAuthoredAnswer(word.id, authored.revisionId, authored.question.id, { optionId: selected, idempotencyKey: key });
        setChecked(result);
      } else {
        const payload = pending ?? {
          wordId: word.id, idempotencyKey: createSecureUuidV4(),
          activityType: "RECOGNITION" as const, payloadVersion: 1 as const,
          result: { correct: selected === word.id },
        };
        setPending(payload);
        await recordRecognition(payload);
      }
      setSaved(true); onSaved();
    } catch (cause) { setError(errorMessage(cause)); }
    finally { inFlight.current = false; setBusy(false); }
  }

  const correctId = authored ? checked?.correctOptionId : word?.id;
  const answerIsCorrect = authored ? checked?.correct === true : selected === word?.id;
  const correctMeaning = choices.find((choice) => choice.wordId === correctId)?.meaning;
  // For reverse questions the word is the answer, so the title must be the prompt.
  const questionWord = authored && word ? { ...word, text: authored.question.prompt, partOfSpeech: null } : word;

  if (!word) return <p className="rounded-3xl border border-[#dce5d9] bg-white p-8 text-center text-sm text-[#758373]">Choose a saved word to begin.</p>;

  return (
    <section className="flex w-full min-w-0 flex-col gap-4" aria-labelledby="choice-word" aria-busy={busy}>
      <PracticeCard word={{ ...questionWord!, pronunciation }} titleId="choice-word" caption={authored?.question.type === "REVERSE_CHOICE" ? "Which word matches this meaning?" : "What does this word mean?"}>
        <h3 className="mb-5 text-xl font-semibold tracking-[-.015em] text-[#2f4d38] sm:text-2xl">{authored?.question.type === "REVERSE_CHOICE" ? "Choose the word" : "Choose the best meaning"}</h3>
        {authored?.question.hint ? <details className="mb-4 text-sm text-[#758373]"><summary className="cursor-pointer py-2">Show hint</summary><p className="mt-2 leading-6">{authored.question.hint}</p></details> : null}
        {loading ? <div className="grid gap-3" role="status" aria-label="Preparing four choices">{[0, 1, 2, 3].map((value) => <div key={value} className="h-14 rounded-xl bg-[#f0f4ec]" />)}<span className="text-xs text-[#758373]">Preparing your choices…</span></div> : null}
        {!loading && !choices.length && error ? <p role="alert" className="text-sm leading-relaxed text-[#a34d42]">{error}</p> : null}
        {!loading && !choices.length && error ? <PracticeButton onClick={() => setLoadVersion((v) => v + 1)}>Retry question</PracticeButton> : null}
        {choices.length ? <div className="grid gap-3" role="group" aria-label="Answer choices">
          {choices.map((choice, index) => {
            const checked = selected === choice.wordId;
            const correct = saved && choice.wordId === correctId;
            const incorrect = saved && checked && !answerIsCorrect;
            const state = correct ? 'border-[#6d9a74] bg-[#eaf4e7] text-[#2e613c]' : incorrect ? 'border-[#c58e7f] bg-[#fcf0ec] text-[#985747]' : checked ? 'border-[#6d9a74] bg-[#f0f6ec] text-[#354d3c]' : 'border-[#dce5d9] bg-white text-[#536850] hover:border-[#9db599] hover:bg-[#f7faf4]';
            return <button key={choice.wordId} type="button" disabled={busy || saved || !!pending || !!attemptKey} aria-pressed={checked} onClick={() => setSelected(choice.wordId)} className={`flex min-h-14 w-full min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-4 text-left text-sm leading-relaxed transition-colors disabled:cursor-default motion-reduce:transition-none ${state}`}>
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-[#eaf0e5] text-xs font-semibold text-[#60775a]" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
              <span dir="auto" className="min-w-0 flex-1 [overflow-wrap:break-word]">{choice.meaning}{correct ? <span className="mt-1 block text-xs font-semibold">Correct answer</span> : null}</span>
              {checked ? <span aria-hidden="true" className="shrink-0 font-semibold">✓</span> : null}
            </button>;
          })}
        </div> : null}
      </PracticeCard>
      {saved ? <div className="grid gap-3" aria-live="polite">
        <p role="status" className={`m-0 rounded-xl p-4 text-sm leading-relaxed ${answerIsCorrect ? 'bg-[#eaf4e7] text-[#356447]' : 'bg-[#fcf0ec] text-[#985747]'}`}>{answerIsCorrect ? 'That’s right. Result saved.' : `The answer is “${correctMeaning}”. Result saved.`}</p>
        {checked?.explanation ? <p className="m-0 px-4 text-sm leading-6 text-[#536850]">{checked.explanation}</p> : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><PracticeButton onClick={onNextRound}>Try this word again</PracticeButton>{onNextWord ? <PracticeButton tone="primary" onClick={onNextWord}>Next card →</PracticeButton> : null}</div>
      </div> : choices.length ? <PracticeButton tone="primary" className="w-full sm:ml-auto sm:w-64" disabled={!selected || busy} onClick={() => void submit()}>{busy ? 'Saving…' : pending || attemptKey ? 'Retry saving answer' : 'Check answer'}</PracticeButton> : null}
      {error && choices.length ? <p role="alert" className="m-0 rounded-xl bg-[#fcf0ec] p-4 text-sm leading-relaxed text-[#a34d42]">{error}</p> : null}
    </section>
  );
}
