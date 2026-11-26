"use client";
import { useState, type FormEvent } from "react";
import { CardIcon } from "../../../shared/ui/components/icon";
import { Notice } from "../../../shared/ui/components/notice";
import type { Word } from "../../vocabulary/types";
import { errorMessage } from "../../../shared/api/http";
import { createSecureUuidV4 } from "../recall-attempt";
import { recordAdditionalPractice, type AdditionalPracticePayload } from "../api";
import { usePracticeHistory } from "../hooks/use-practice-history";
import { HistoryRow } from "./history-row";
// Parent keys this component by word ID: data never flashes under another word.
export function PracticeHistory({ word, refreshVersion = 0 }: { word: Word; refreshVersion?: number }) {
  const history = usePracticeHistory(word.id, refreshVersion);
  return (
    <details className="group w-full min-w-0 overflow-hidden rounded-xl bg-transparent" aria-busy={history.loading}>
      <summary className="flex min-h-12 list-none cursor-pointer items-center justify-between gap-3 px-5 py-3 text-sm font-semibold text-[var(--color-text)] marker:hidden [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2.5">History<span className="grid h-6 min-w-6 place-items-center rounded-lg bg-[var(--color-primary-soft)] px-1.5 text-[11px] font-bold text-[var(--color-primary)]">{history.events.length}</span></span>
        <CardIcon kind="arrow" className="h-4 w-4 rotate-90 text-[var(--color-muted-text)] transition-transform group-open:-rotate-90 motion-reduce:transition-none" />
      </summary>
      <div className="border-t border-[var(--color-border)] px-5 pb-5 pt-4">
        <p className="mb-3 mt-0 text-[11px] text-[var(--color-muted-text)]">Recent sessions for {word.text}</p>
        <Notice value={history.error ? { tone: "error", text: "History could not load: " + history.error } : null} />
        {history.error && <button className="button button-secondary" onClick={history.reload}>Retry loading history</button>}
        {history.loading && !history.events.length ? (
          <div className="loading-state"><span className="spinner" />Loading history…</div>
        ) : !history.error && !history.events.length ? (
          <div className="flex min-h-28 flex-col items-center justify-center text-center text-[var(--color-muted-text)]"><CardIcon kind="history" className="mb-2 h-[22px] w-[22px] text-[var(--color-primary)]" /><p className="m-0 text-[11px] leading-[1.65]">No practice sessions yet.</p></div>
        ) : (
          <div className="grid">{history.events.map((event) => <HistoryRow key={event.id} event={event} />)}</div>
        )}
        {history.cursor && <button className="mt-[9px] flex w-full items-center justify-between border-0 border-t border-[var(--color-border)] bg-transparent pt-2.5 text-[10px] font-semibold text-[var(--color-primary)] disabled:cursor-wait disabled:opacity-50" disabled={history.loading} onClick={history.more}>{history.loading ? "Loading…" : "Load earlier sessions"}<CardIcon kind="arrow" className="h-3.5 w-3.5" /></button>}
        <AdditionalActivityLogger word={word} onSaved={history.reload} />
      </div>
    </details>
  );
}

function AdditionalActivityLogger({ word, onSaved }: { word: Word; onSaved: () => void }) {
  const [activity, setActivity] = useState<AdditionalPracticePayload["activityType"]>("TRANSLATION");
  const [answer, setAnswer] = useState("");
  const [correct, setCorrect] = useState("true");
  const [selfAssessment, setSelfAssessment] = useState<"NEEDS_PRACTICE" | "OK" | "GOOD">("OK");
  const [pending, setPending] = useState<AdditionalPracticePayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [heard, setHeard] = useState(false);

  function speakWord() {
    if (!("speechSynthesis" in window)) { setError("Speech playback is not available in this browser."); return; }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(word.text));
    setHeard(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || saved) return;
    setBusy(true); setError("");
    const payload = pending ?? {
      wordId: word.id,
      idempotencyKey: createSecureUuidV4(),
      activityType: activity,
      payloadVersion: 1 as const,
      result: activity === "PRONUNCIATION"
        ? { selfAssessment, ...(answer.trim() ? { response: answer } : {}) }
        : { correct: correct === "true", ...(answer.trim() ? { response: answer } : {}) },
    };
    setPending(payload);
    try {
      await recordAdditionalPractice(payload);
      setSaved(true); setPending(null); setAnswer(""); setHeard(false); onSaved();
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <details className="additional-activity" onToggle={(event) => { if (!event.currentTarget.open) return; }}>
    <summary>Log translation, listening, or pronunciation practice</summary>
    <p>Record a self-checked activity for <strong>{word.text}</strong>. A failed save keeps the same event key for safe retry.</p>
    {saved ? <div><p className="studio-success" role="status">Practice result saved to your history.</p><button className="button button-quiet button-small" type="button" onClick={() => { setSaved(false); setError(""); setPending(null); }}>Log another activity</button></div> : <form className="additional-activity-form" onSubmit={(event) => void save(event)}>
      <label>Activity<select value={activity} disabled={busy || !!pending} onChange={(event) => setActivity(event.target.value as AdditionalPracticePayload["activityType"])}><option value="TRANSLATION">Translation</option><option value="LISTENING">Listening</option><option value="PRONUNCIATION">Pronunciation</option></select></label>
      {activity !== "TRANSLATION" ? <button className="button button-quiet button-small" type="button" onClick={speakWord} disabled={busy}>{heard ? "Play word again" : "Listen to the word"}</button> : null}
      <label>{activity === "TRANSLATION" ? "Your translation" : activity === "LISTENING" ? "What did you hear? (optional)" : "Pronunciation note (optional)"}<textarea value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={2000} rows={2} required={activity === "TRANSLATION"} disabled={busy || !!pending} /></label>
      {activity === "PRONUNCIATION" ? <label>Self assessment<select value={selfAssessment} disabled={busy || !!pending} onChange={(event) => setSelfAssessment(event.target.value as typeof selfAssessment)}><option value="NEEDS_PRACTICE">Needs practice</option><option value="OK">Okay</option><option value="GOOD">Good</option></select></label> : <label>How did it go?<select value={correct} disabled={busy || !!pending} onChange={(event) => setCorrect(event.target.value)}><option value="true">Correct</option><option value="false">Needs another look</option></select></label>}
      {error ? <p className="admin-error" role="alert">{error}</p> : null}
      <button className="button button-secondary button-small" disabled={busy}>{busy ? "Saving…" : pending ? "Retry saving" : "Save practice"}</button>
    </form>}
  </details>;
}
