"use client";

import { useEffect, useState } from "react";
import { ApiError, errorMessage, isAborted } from "../../../shared/api/http";
import { getWordDetail, type WordDetail } from "../../vocabulary/api";
import { getAuthoredQuestions, checkAuthoredAnswer, type LearnerQuestion, type CheckedAnswer } from "../../vocabulary/authoring/api";
import type { Word } from "../../vocabulary/types";
import type { usePractice } from "../hooks/use-practice";
import { PracticeButton, PracticeCard } from "./practice-ui";

function formatAppointment(appointment: NonNullable<ReturnType<typeof usePractice>["appointment"]>) {
  if (appointment.appointmentType === "RETRY" && appointment.nextRetryAt) {
    const localTime = new Date(appointment.nextRetryAt).toLocaleString(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: appointment.timeZone,
    });
    return `${localTime} · ${appointment.timeZone}`;
  }
  if (!appointment.nextReviewDate) return null;
  const [year, month, day] = appointment.nextReviewDate.split("-").map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  const date = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(calendarDate);
  const relative = appointment.daysUntil === 0
    ? "Today"
    : appointment.daysUntil === 1
      ? "Tomorrow"
      : `In ${appointment.daysUntil} days`;
  return `${date} · ${relative} · ${appointment.timeZone}`;
}

export function RecallPractice({ word, practice, onBrowse, onSkip, onNextWord, nextLoading = false }: {
  word: Word | null;
  practice: ReturnType<typeof usePractice>;
  onBrowse: () => void;
  onSkip: () => void;
  onNextWord: () => void;
  nextLoading?: boolean;
}) {
  const [authored, setAuthored] = useState<{ revisionId: string; question: LearnerQuestion } | null>(null);
  const [feedback, setFeedback] = useState<CheckedAnswer | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [detail, setDetail] = useState<WordDetail | null>(null);
  const [loading, setLoading] = useState(!!word);
  const [failure, setFailure] = useState<{ message: string; inaccessible: boolean } | null>(null);
  const [request, setRequest] = useState(0);
  const [revealed, setRevealed] = useState(!!practice.pending || practice.saved);
  const wordId = word?.id;

  useEffect(() => {
    if (!wordId) return;
    const controller = new AbortController();
    void Promise.all([getWordDetail(wordId, controller.signal), getAuthoredQuestions(wordId, controller.signal)]).then(async ([value, questions]) => {
      if (controller.signal.aborted) return;
      setDetail(value);
      const recalls = questions.questions.filter((q) => q.type === "RECALL");
      const question = recalls[Math.floor(Math.random() * recalls.length)];
      if (questions.revisionId && question) {
        setAuthored({ revisionId: questions.revisionId, question });
        if (practice.pending || practice.saved) {
          const result = await checkAuthoredAnswer(wordId, questions.revisionId, question.id, {});
          if (!controller.signal.aborted) setFeedback(result);
        }
      }
    }).catch((cause: unknown) => {
      if (controller.signal.aborted || isAborted(cause)) return;
      const inaccessible = cause instanceof ApiError && [403, 404].includes(cause.status);
      setFailure({ message: errorMessage(cause), inaccessible });
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [wordId, request]);

  async function reveal() {
    if (revealing || loading || !word) return;
    setRevealing(true); setRevealError(null);
    try {
      if (authored) setFeedback(await checkAuthoredAnswer(word.id, authored.revisionId, authored.question.id, {}));
      setRevealed(true);
    } catch (cause) { setRevealError(errorMessage(cause)); }
    finally { setRevealing(false); }
  }

  if (!word) return <div className="rounded-3xl border border-[#dce5d9] bg-white p-8 text-center"><h2 className="text-xl font-semibold">Choose a word to begin</h2><PracticeButton onClick={onBrowse}>Browse saved words</PracticeButton></div>;

  const definitions = authored && feedback ? [{ id: authored.question.id, partOfSpeech: "", meaning: feedback.meaning }] : detail?.definitions.filter((item) => item.meaning.trim()) ?? [];
  const translations = detail?.translations?.filter((item) => item.text.trim()) ?? [];
  const examples = detail?.examples?.filter((item) => item.sentence.trim()) ?? [];
  const appointment = practice.appointment ? formatAppointment(practice.appointment) : null;
  const locked = practice.busy || practice.pending || practice.saved;

  return (
    <section className="flex w-full min-w-0 flex-col gap-4" aria-labelledby="recall-word" aria-busy={practice.busy}>
      <PracticeCard word={detail ? { ...word, pronunciation: detail.pronunciation, imageUrl: detail.imageUrl, imageAlt: detail.imageAlt } : word} titleId="recall-word" caption="Recall the meaning">
        {!revealed ? (
          <div className="flex min-w-0 flex-col items-start gap-4">
            <h3 className="m-0 text-2xl font-semibold leading-[1.3] tracking-[-.02em] text-[#2f4d38] sm:text-[1.75rem]">{authored?.question.prompt || "Can you bring the meaning to mind?"}</h3>
            {authored?.question.hint ? <details className="text-sm text-[#758373]"><summary className="cursor-pointer py-2">Show hint</summary><p className="mt-2 leading-6">{authored.question.hint}</p></details> : null}
            {revealError ? <p role="alert" className="text-sm text-[#a34d42]">{revealError}</p> : null}
            {failure ? <div className="grid gap-2"><p role="alert" className="text-sm text-[#a34d42]">{failure.message}</p>{!failure.inaccessible ? <PracticeButton onClick={() => { setFailure(null); setLoading(true); setRequest((v) => v + 1); }}>Retry loading</PracticeButton> : null}</div> : null}
            <p className="m-0 text-sm leading-relaxed text-[#758373]">Take a moment. Say it in your head, then reveal the answer to check yourself.</p>
            <PracticeButton tone="primary" className="w-full sm:w-auto" disabled={loading || revealing || !!failure} onClick={() => void reveal()}>{revealing ? "Revealing…" : "Reveal meaning"}</PracticeButton>
            <details className="w-full min-w-0 text-sm text-[#758373]">
              <summary className="cursor-pointer py-2">Add a recall note (optional)</summary>
              <div className="mt-2 grid gap-3">
                <label htmlFor={`recall-answer-${word.id}`}>Your answer, in any language</label>
                <textarea id={`recall-answer-${word.id}`} dir="auto" rows={3} maxLength={2000} value={practice.response} onChange={(event) => practice.setResponse(event.target.value)} disabled={locked} className="w-full min-w-0 resize-y rounded-xl border border-[#d7e2d7] bg-[#fafcf9] p-3 text-base text-[#354d3c]" />
                <fieldset className="min-w-0 border-0 p-0">
                  <legend className="mb-2">Confidence (optional)</legend>
                  <div className="flex flex-wrap gap-2">{([['LOW', 'Low'], ['MEDIUM', 'Medium'], ['HIGH', 'High']] as const).map(([value, label]) => <PracticeButton key={value} disabled={locked} aria-pressed={practice.confidence === value} className={practice.confidence === value ? 'border-[#638a69] bg-[#eaf2e7]' : ''} onClick={() => practice.setConfidence(value)}>{label}</PracticeButton>)}</div>
                </fieldset>
              </div>
            </details>
          </div>
        ) : (
          <div className="grid min-w-0 gap-5" aria-label="Word meanings and examples">
            {loading ? <p role="status" className="text-sm text-[#758373]">Loading the meaning…</p> : null}
            {failure ? <div className="grid gap-3"><p role="alert" className="text-sm leading-relaxed text-[#a34d42]">{failure.message}</p>{!failure.inaccessible ? <PracticeButton onClick={() => { setFailure(null); setLoading(true); setRequest((value) => value + 1); }}>Retry loading meaning</PracticeButton> : null}</div> : null}
            {!loading && !failure ? <>
              <div className="grid gap-4">{definitions.map((item) => <div key={item.id}>{item.partOfSpeech ? <p className="mb-1 text-xs italic text-[#758373]">{item.partOfSpeech}</p> : null}<p dir="auto" className="m-0 text-lg leading-relaxed text-[#354d3c]">{item.meaning}</p></div>)}</div>
              {feedback?.explanation ? <p className="m-0 text-sm leading-6 text-[#536850]">{feedback.explanation}</p> : null}
              {translations.length ? <div className="grid gap-2"><h3 className="m-0 text-sm font-semibold text-[#758373]">Translations</h3>{translations.map((item, index) => <p key={item.id ?? index} dir="auto" className="m-0 text-sm leading-relaxed text-[#354d3c]">{item.text} <span className="text-xs text-[#859181]">{item.languageId}</span></p>)}</div> : null}
              {examples.length ? <div className="grid gap-2"><h3 className="m-0 text-sm font-semibold text-[#758373]">In a sentence</h3>{examples.map((item, index) => <div key={item.id ?? index}><p className="m-0 text-sm leading-relaxed text-[#536850]">“{item.sentence}”</p>{item.translation ? <p dir="auto" className="mb-0 mt-1 text-xs text-[#859181]">{item.translation}</p> : null}</div>)}</div> : null}
              {!definitions.length && !translations.length && !examples.length ? <p className="text-sm text-[#758373]">No meaning or example has been added yet.</p> : null}
              {practice.response ? <div className="rounded-xl bg-[#f3f6f0] p-3"><p className="mb-1 text-xs text-[#758373]">Your recall note</p><p dir="auto" className="m-0 whitespace-pre-wrap text-sm text-[#536850]">{practice.response}</p></div> : null}
            </> : null}
          </div>
        )}
      </PracticeCard>

      {practice.error ? <p role="alert" className="m-0 rounded-xl bg-[#fcf0ec] p-4 text-sm leading-relaxed text-[#a34d42]">{practice.error}</p> : null}
      {practice.saved ? (
        <div className="grid gap-4 rounded-2xl bg-[#eaf2e7] p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" role="status">
          <div><strong className="text-sm text-[#356447]">Result saved</strong><p className="mb-0 mt-1 text-sm leading-relaxed text-[#6b7d66]">{practice.busy ? 'Updating your schedule…' : practice.refreshError ? 'Your result is safe. Your next review could not be loaded.' : appointment ? `Next review: ${appointment}` : 'Your review schedule is up to date.'}</p>{practice.refreshError ? <PracticeButton tone="quiet" disabled={practice.busy} onClick={() => void practice.refreshSchedule()}>Refresh schedule</PracticeButton> : null}</div>
          <PracticeButton tone="primary" disabled={nextLoading} onClick={onNextWord}>{nextLoading ? 'Loading next card…' : 'Next card →'}</PracticeButton>
        </div>
      ) : practice.busy ? <p role="status" className="py-3 text-center text-sm text-[#6b7d66]">Saving your result…</p> : practice.pending ? (
        <div className="flex flex-wrap gap-3"><PracticeButton tone="primary" onClick={() => void practice.retry()}>Retry saving result</PracticeButton>{practice.canChooseAnother ? <PracticeButton onClick={onSkip}>Choose another word</PracticeButton> : null}</div>
      ) : revealed && !failure ? (
        <div className="grid gap-3">
          <p className="mb-0 text-center text-sm text-[#758373]">How did you do? Remembering one meaning counts.</p>
          <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2"><PracticeButton disabled={loading} onClick={() => void practice.submit(false, practice.response, practice.confidence)}>I don’t know yet</PracticeButton><PracticeButton tone="primary" disabled={loading} onClick={() => void practice.submit(true, practice.response, practice.confidence)}>I know this</PracticeButton></div>
          <PracticeButton tone="quiet" onClick={onSkip}>Skip this card</PracticeButton>
        </div>
      ) : <PracticeButton tone="quiet" onClick={onSkip}>{failure?.inaccessible ? 'Choose another word' : 'Skip this card'}</PracticeButton>}
    </section>
  );
}
