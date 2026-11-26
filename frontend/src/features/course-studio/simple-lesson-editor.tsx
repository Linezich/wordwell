"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "../../shared/api/http";
import { getSimpleLesson, saveSimpleLesson, type SimpleLessonDocument, type SimpleLessonQuestion } from "./api";

const input = "w-full min-w-0 rounded-xl border border-[#cbd9ce] bg-white px-3 py-2.5 text-base text-[#233d30] outline-none focus:border-[#39734f] focus:ring-2 focus:ring-[#dceadf] disabled:opacity-60";
const secondary = "min-h-11 rounded-xl border border-[#cbd9ce] bg-white px-4 py-2 text-sm font-medium text-[#294a37] hover:bg-[#f1f6f0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#39734f] disabled:opacity-50";
const primary = "min-h-11 rounded-xl bg-[#306645] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#254e36] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#39734f] disabled:opacity-50";

export function SimpleLessonEditor({ lessonId, userId, title, canPublish, canEditQuestions, canPublishQuestions, onSaved, onDirtyChange }: { lessonId: string; userId: string; title: string; canPublish: boolean; canEditQuestions: boolean; canPublishQuestions: boolean; onSaved: () => Promise<void>; onDirtyChange: (dirty: boolean) => void }) {
  const query = useQuery({ queryKey: ["lesson-editor", userId, lessonId], queryFn: ({ signal }) => getSimpleLesson(lessonId, signal), staleTime: 0, refetchOnWindowFocus: false });
  if (query.isPending || query.isFetching) return <p className="py-8 text-sm text-[#52675a]" role="status">Loading lesson editor…</p>;
  if (query.error) return <div className="py-6"><p role="alert" className="text-sm text-red-800">{errorMessage(query.error)}</p><button type="button" className={secondary} onClick={() => void query.refetch()}>Retry</button></div>;
  return <LessonForm key={lessonId} initial={query.data} lessonId={lessonId} userId={userId} title={title} canPublish={canPublish} canEditQuestions={canEditQuestions} canPublishQuestions={canPublishQuestions} onSaved={onSaved} onDirtyChange={onDirtyChange} />;
}

function LessonForm({ initial, lessonId, userId, title, canPublish, canEditQuestions, canPublishQuestions, onSaved, onDirtyChange }: { initial: SimpleLessonDocument; lessonId: string; userId: string; title: string; canPublish: boolean; canEditQuestions: boolean; canPublishQuestions: boolean; onSaved: () => Promise<void>; onDirtyChange: (dirty: boolean) => void }) {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(initial);
  const [text, setText] = useState(initial.text);
  const [imageUrl, setImageUrl] = useState(initial.imageUrl ?? "");
  const [imageAlt, setImageAlt] = useState(initial.imageAlt ?? "");
  const [rules, setRules] = useState(initial.rules);
  const [questions, setQuestions] = useState(initial.questions);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = JSON.stringify({ text, imageUrl, imageAlt, rules, questions }) !== JSON.stringify({ text: saved.text, imageUrl: saved.imageUrl ?? "", imageAlt: saved.imageAlt ?? "", rules: saved.rules, questions: saved.questions });
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const leave = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const navigate = (event: MouseEvent) => { const link = event.target instanceof Element ? event.target.closest("a[href]") : null; if (link && !window.confirm("Leave without saving your lesson changes?")) { event.preventDefault(); event.stopPropagation(); } };
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", navigate, true);
    return () => { window.removeEventListener("beforeunload", leave); document.removeEventListener("click", navigate, true); };
  }, [dirty]);
  function updateQuestion(index: number, patch: Partial<SimpleLessonQuestion>) { setQuestions((current) => current.map((question, position) => position === index ? { ...question, ...patch } : question)); }
  async function save(publish: boolean) {
    setBusy(true); setError(""); setNotice("");
    try {
      const value = await saveSimpleLesson(lessonId, { baseRevision: saved.revision, text, imageUrl, imageAlt, rules, questions, publish });
      setSaved(value); setText(value.text); setImageUrl(value.imageUrl ?? ""); setImageAlt(value.imageAlt ?? ""); setRules(value.rules); setQuestions(value.questions);
      queryClient.setQueryData(["lesson-editor", userId, lessonId], value);
      setNotice(value.status === "PUBLISHED" ? "Lesson saved and published." : "Draft saved.");
      await queryClient.invalidateQueries({ queryKey: ["lessons", userId] });
      try { await onSaved(); } catch { setNotice("Lesson saved. Refresh the course list to see its updated status."); }
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const submitter = (event.nativeEvent as SubmitEvent).submitter; void save(submitter instanceof HTMLButtonElement && submitter.value === "publish"); }
  async function reload() {
    if (dirty && !window.confirm("Discard your changes and reload the saved lesson?")) return;
    setBusy(true); setError("");
    try { const value = await getSimpleLesson(lessonId); setSaved(value); setText(value.text); setImageUrl(value.imageUrl ?? ""); setImageAlt(value.imageAlt ?? ""); setRules(value.rules); setQuestions(value.questions); queryClient.setQueryData(["lesson-editor", userId, lessonId], value); setNotice("Saved lesson loaded."); } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
  }
  const published = saved.status === "PUBLISHED";
  const maySave = !published || (canPublish && (!questions.length || canPublishQuestions));
  return <form onSubmit={submit} className="mt-5 min-w-0 rounded-2xl border border-[#dce6db] bg-white text-[#233d30]" aria-label={`Edit ${title}`}>
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e5ebe3] px-4 py-5 sm:px-6">
      <div className="min-w-0"><p className="text-xs font-medium text-[#5d7061]">{published ? "Published lesson" : "Lesson draft"} · {dirty ? "Unsaved changes" : "Saved"}</p><h3 className="mt-1 break-words text-xl font-semibold">{title}</h3><p className="mt-1 text-sm text-[#5d7061]">Text, a few rules, and an optional check at the end.</p></div>
      <button type="button" className={secondary} aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? "Back to editing" : "Preview lesson"}</button>
    </header>
    <fieldset disabled={busy} className="m-0 min-w-0 space-y-7 border-0 p-4 sm:p-6">
      {preview ? <div className="mx-auto max-w-prose space-y-6"><h4 className="text-lg font-semibold">Lesson preview</h4>{imageUrl ? <img src={imageUrl} alt={imageAlt} referrerPolicy="no-referrer" className="max-h-80 w-full rounded-2xl object-contain bg-[#f0f6ef]" /> : null}<p className="whitespace-pre-wrap break-words leading-8">{text || "Your lesson text will appear here."}</p>{rules.length ? <aside className="rounded-xl bg-[#f0f6ef] p-5"><h4 className="font-semibold">Rules to remember</h4><ul className="mt-3 list-disc space-y-3 pl-5">{rules.map((rule, index) => <li key={index} className="whitespace-pre-wrap break-words leading-7">{rule}</li>)}</ul></aside> : null}{questions.length ? <section className="space-y-5"><h4 className="font-semibold">Check your understanding</h4>{questions.map((question, index) => <div key={index}><p className="font-medium">{index + 1}. {question.prompt}</p><ol className="mt-3 grid gap-2 sm:grid-cols-2">{question.options.map((option, i) => <li key={i} className="rounded-lg border border-[#dce6db] p-3 text-sm">{String.fromCharCode(65 + i)}. {option}</li>)}</ol></div>)}</section> : <p className="text-sm text-[#5d7061]">No questions. Learners can finish after reading.</p>}</div> : <>
        <label className="block space-y-2"><span className="text-base font-semibold">Lesson text</span><span className="block text-sm text-[#5d7061]">Explain the idea in short paragraphs. Blank lines separate paragraphs.</span><textarea className={`${input} min-h-64 resize-y leading-7`} rows={10} maxLength={20000} value={text} onChange={(event) => setText(event.target.value)} placeholder="Explain what the learner should understand…" /><span className="block text-right text-xs text-[#5d7061]">{text.length.toLocaleString()} / 20,000</span></label>
        <section className="grid gap-3 rounded-xl bg-[#f1f5ed] p-4"><div><h4 className="font-semibold">Optional lesson image</h4><p className="text-sm leading-6 text-[#5d7061]">Use an HTTPS image address. External images are displayed by the browser and are not stored by this app.</p></div>{imageUrl ? <><img src={imageUrl} alt={imageAlt} referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; const fallback = event.currentTarget.nextElementSibling; if (fallback) fallback.removeAttribute("hidden"); }} className="max-h-64 w-full rounded-xl object-contain bg-white" /><p hidden className="text-sm text-[#748477]">Image unavailable. Check the HTTPS address.</p></> : null}<label className="grid gap-2 text-sm font-medium">HTTPS image URL<input type="url" className={input} maxLength={2048} value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://example.com/image.jpg" /></label><label className="grid gap-2 text-sm font-medium">Image description (alt text)<input type="text" className={input} maxLength={200} required={!!imageUrl} value={imageAlt} onChange={(event) => setImageAlt(event.target.value)} placeholder="Describe what the image shows" /></label>{imageUrl ? <button type="button" className={secondary} onClick={() => { setImageUrl(""); setImageAlt(""); }}>Remove image</button> : null}</section>
        <section aria-labelledby="lesson-rules-heading"><div className="flex flex-wrap items-center justify-between gap-3"><div><h4 id="lesson-rules-heading" className="font-semibold">Rules to remember</h4><p className="text-sm text-[#5d7061]">Optional. Keep each rule short; include an example if helpful.</p></div><button type="button" className={secondary} disabled={rules.length >= 12} onClick={() => setRules([...rules, ""])}>Add rule</button></div>{rules.length ? <div className="mt-4 space-y-3">{rules.map((rule, index) => <div key={index} className="flex items-start gap-2"><label className="min-w-0 flex-1"><span className="sr-only">Rule {index + 1}</span><textarea required className={input} rows={2} maxLength={1500} value={rule} onChange={(event) => setRules(rules.map((value, i) => i === index ? event.target.value : value))} /></label><button type="button" className={secondary} aria-label={`Remove rule ${index + 1}`} onClick={() => setRules(rules.filter((_, i) => i !== index))}>Remove</button></div>)}</div> : <p className="mt-3 text-sm text-[#5d7061]">No rules added.</p>}</section>
        <section aria-labelledby="lesson-questions-heading"><div className="flex flex-wrap items-center justify-between gap-3"><div><h4 id="lesson-questions-heading" className="font-semibold">Questions at the end</h4><p className="text-sm text-[#5d7061]">Optional. Four choices and one correct answer.</p></div><button type="button" className={secondary} disabled={!canEditQuestions || questions.length >= 10} onClick={() => setQuestions([...questions, { prompt: "", options: ["", "", "", ""], correctIndex: 0 }])}>Add question</button></div>{!canEditQuestions ? <p className="mt-3 text-sm text-[#5d7061]">Exercise editing permission is required to change questions.</p> : null}<fieldset disabled={!canEditQuestions} className="m-0 mt-4 min-w-0 space-y-4 border-0 p-0">{questions.map((question, index) => <section key={index} className="min-w-0 rounded-xl border border-[#dce6db] p-4"><div className="mb-3 flex items-center justify-between gap-2"><h5 className="font-semibold">Question {index + 1}</h5><button type="button" className={secondary} onClick={() => setQuestions(questions.filter((_, i) => i !== index))}>Remove</button></div><label className="block space-y-2"><span className="text-sm font-medium">Question</span><textarea required maxLength={1000} rows={2} className={input} value={question.prompt} onChange={(event) => updateQuestion(index, { prompt: event.target.value })} /></label><p className="mb-2 mt-4 text-sm text-[#5d7061]">Select the correct answer.</p><div className="grid min-w-0 gap-3 sm:grid-cols-2">{question.options.map((option, optionIndex) => <div key={optionIndex} className="flex min-w-0 items-center gap-2"><label className="flex min-h-11 shrink-0 items-center gap-2"><input type="radio" name={`correct-${index}`} checked={question.correctIndex === optionIndex} onChange={() => updateQuestion(index, { correctIndex: optionIndex })} className="size-4 accent-[#306645]" aria-label={`Option ${String.fromCharCode(65 + optionIndex)} is correct for question ${index + 1}`} /><span className="text-sm">{String.fromCharCode(65 + optionIndex)}</span></label><input required maxLength={300} className={input} aria-label={`Question ${index + 1}, option ${String.fromCharCode(65 + optionIndex)}`} value={option} onChange={(event) => updateQuestion(index, { options: question.options.map((value, i) => i === optionIndex ? event.target.value : value) })} /></div>)}</div></section>)}</fieldset>{!questions.length ? <p className="text-sm text-[#5d7061]">Reading-only lesson. No quiz is required.</p> : null}</section>
      </>}
      {saved.extraBlocks ? <p className="text-sm text-[#5d7061]">{saved.extraBlocks} existing media {saved.extraBlocks === 1 ? "block is" : "blocks are"} preserved and shown after the rules.</p> : null}
    </fieldset>
    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e5ebe3] px-4 py-4 sm:px-6"><div className="min-w-0 text-sm" aria-live="polite">{error ? <p role="alert" className="text-red-800">{error}</p> : <p className="text-[#5d7061]">{notice || (published ? "Saving updates the published lesson immediately." : "Save your draft, then publish when ready.")}</p>}{!maySave ? <p className="text-[#5d7061]">Publishing permission is required to change a published lesson.</p> : null}</div><div className="flex flex-wrap gap-2"><button type="button" className={secondary} disabled={busy} onClick={() => void reload()}>Reload saved</button><button className={published ? primary : secondary} type="submit" value="save" disabled={busy || !maySave}>{busy ? "Saving…" : published ? "Save changes" : "Save draft"}</button>{!published && canPublish ? <button className={primary} type="submit" value="publish" disabled={busy || !text.trim() || (!!questions.length && !canPublishQuestions)}>Save & publish</button> : null}</div></footer>
  </form>;
}
