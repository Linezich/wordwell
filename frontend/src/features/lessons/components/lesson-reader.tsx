"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { errorMessage } from "../../../shared/api/http";
import { getLessonBlocks, getLessonExercises, getLessonProgress, getLessonWordDetails, lessonKeys, saveLessonProgress, startExerciseAttempt, submitExerciseAttempt, type ExerciseQuestion, type Lesson, type LessonBlock, type LessonExercise } from "../api";

const primary = "min-h-11 rounded-xl bg-[#306645] px-5 py-3 text-sm font-semibold text-white hover:bg-[#254e36] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#39734f] disabled:opacity-50";
const secondary = "min-h-11 rounded-xl border border-[#cbd9ce] bg-white px-4 py-2.5 text-sm font-medium text-[#294a37] hover:bg-[#f1f6f0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#39734f] disabled:opacity-50";

function isSafeMediaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function LessonReader({ userId, lesson, courseTitle, moduleTitle, onBack, nextLesson, onNext }: { userId: string; lesson: Lesson; courseTitle?: string; moduleTitle?: string; onBack: () => void; nextLesson?: Lesson; onNext: () => void }) {
  const queryClient = useQueryClient();
  const progress = useQuery({ queryKey: lessonKeys.progress(userId, lesson.id), queryFn: ({ signal }) => getLessonProgress(lesson.id, signal) });
  const blocks = useQuery({ queryKey: lessonKeys.blocks(userId, lesson.id), queryFn: ({ signal }) => getLessonBlocks(lesson.id, signal) });
  const vocabulary = useQuery({ queryKey: lessonKeys.vocabulary(userId, lesson.id), queryFn: ({ signal }) => getLessonWordDetails(lesson.id, signal) });
  const exercises = useQuery({ queryKey: lessonKeys.exercises(userId, lesson.id), queryFn: ({ signal }) => getLessonExercises(lesson.id, signal) });
  const complete = useMutation({ mutationFn: () => saveLessonProgress(lesson.id, 100), onSuccess: async (value) => { queryClient.setQueryData(lessonKeys.progress(userId, lesson.id), value); await queryClient.invalidateQueries({ queryKey: lessonKeys.myProgress(userId) }); } });
  const completed = complete.data?.completed ?? progress.data?.completed ?? false;
  const content = blocks.data ?? [];
  const rules = content.filter((block) => block.type === "RULE");
  const reading = content.filter((block) => block.type !== "RULE");
  const wordCount = content.filter((block) => ["TEXT", "RULE"].includes(block.type)).reduce((total, block) => total + block.content.trim().split(/\s+/).filter(Boolean).length, 0);
  return <section className="mx-auto w-full min-w-0 max-w-3xl text-[#233d30]" aria-labelledby="reading-title">
    <button type="button" className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-medium text-[#48634f] hover:text-[#233d30] focus-visible:outline-2 focus-visible:outline-[#39734f]" onClick={onBack}><span aria-hidden="true">←</span> All lessons</button>
    <article className="min-w-0 rounded-2xl border border-[#dce6db] bg-white">
      <header className="border-b border-[#e5ebe3] px-5 py-6 sm:px-9 sm:py-8"><nav className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-[#5d7061]" aria-label="Lesson location"><span>{courseTitle || "Course"}</span><span aria-hidden="true">/</span><span>{moduleTitle || "Chapter"}</span></nav><div className="mt-5 flex flex-wrap items-center gap-3 text-sm text-[#5d7061]"><span>Lesson {lesson.order}</span>{wordCount ? <span>{Math.max(1, Math.ceil(wordCount / 180))} min read</span> : null}{completed ? <span className="font-medium text-[#306645]">Completed</span> : null}{lesson.status !== "PUBLISHED" ? <span>Draft preview</span> : null}</div><h2 id="reading-title" className="mt-2 break-words text-2xl leading-tight font-semibold sm:text-3xl">{lesson.title}</h2>{lesson.description ? <p className="mt-3 break-words text-base leading-7 text-[#5d7061]" dir="auto">{lesson.description}</p> : null}</header>
      <div className="space-y-8 px-5 py-7 sm:px-9 sm:py-9">
        {blocks.isPending ? <p role="status" className="text-sm text-[#5d7061]">Loading lesson text…</p> : blocks.error ? <LoadError error={blocks.error} retry={() => void blocks.refetch()} /> : content.length ? <>
          <div className="space-y-6">{reading.filter((block) => block.type === "TEXT").map((block) => <ContentBlock key={block.id} block={block} />)}</div>
          {rules.length ? <aside className="rounded-xl bg-[#f0f6ef] p-5 sm:p-6" aria-labelledby="reading-rules"><h3 id="reading-rules" className="text-lg font-semibold">Rules to remember</h3><ul className="mt-4 list-disc space-y-4 pl-5">{rules.map((rule) => <li key={rule.id} className="whitespace-pre-wrap break-words pl-1 text-base leading-8" dir="auto">{rule.content}</li>)}</ul></aside> : null}
          {reading.filter((block) => block.type !== "TEXT").map((block) => <ContentBlock key={block.id} block={block} />)}
        </> : <p className="text-sm text-[#5d7061]">This lesson has no reading material yet.</p>}
        {vocabulary.isPending ? <p role="status" className="text-sm text-[#5d7061]">Loading vocabulary…</p> : vocabulary.error ? <LoadError error={vocabulary.error} retry={() => void vocabulary.refetch()} /> : vocabulary.data?.length ? <details className="border-y border-[#e5ebe3] py-2"><summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">Lesson vocabulary ({vocabulary.data.length})</summary><dl className="space-y-4 pb-4 pt-2">{vocabulary.data.map((word) => <div key={word.id}><dt className="font-semibold">{word.text}</dt>{word.definitions.map((definition) => <dd key={definition.id} className="mt-1 break-words text-sm leading-6 text-[#5d7061]">{definition.meaning}</dd>)}</div>)}</dl></details> : null}
        {exercises.isPending ? <p role="status" className="text-sm text-[#5d7061]">Loading questions…</p> : exercises.error ? <LoadError error={exercises.error} retry={() => void exercises.refetch()} /> : exercises.data?.length ? <section className="space-y-5 border-t border-[#e5ebe3] pt-7" aria-labelledby="reading-check"><div><h3 id="reading-check" className="text-lg font-semibold">Check your understanding</h3><p className="mt-1 text-sm leading-6 text-[#5d7061]">Try the questions below. You can also finish after reading.</p></div>{exercises.data.map((exercise) => <LessonQuiz key={exercise.id} userId={userId} lessonId={lesson.id} exercise={exercise} />)}</section> : null}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#e5ebe3] bg-[#f8faf6] px-5 py-5 sm:px-9"><div className="min-w-0 flex-1"><p className="font-semibold">{completed ? "Lesson complete" : "Finished reading?"}</p><p className="mt-1 text-sm leading-6 text-[#5d7061]">{completed ? "Your progress is saved to your account." : "Mark this lesson complete to save your place."}</p>{progress.error ? <LoadError error={progress.error} retry={() => void progress.refetch()} /> : null}{complete.error ? <p className="mt-2 text-sm text-red-800" role="alert">{errorMessage(complete.error)}</p> : null}</div>{completed && nextLesson ? <button type="button" className={primary} onClick={() => { onNext(); window.scrollTo({ top: 0, behavior: "instant" }); }}>Next lesson <span aria-hidden="true">→</span></button> : completed ? <button type="button" className={secondary} onClick={onBack}>Back to lessons</button> : <button type="button" className={primary} disabled={complete.isPending || progress.isPending || !!progress.error || blocks.isPending || !!blocks.error || !content.length} onClick={() => complete.mutate()}>{complete.isPending ? "Saving…" : "Complete lesson"}</button>}</footer>
    </article>
  </section>;
}

function LoadError({ error, retry }: { error: unknown; retry: () => void }) { return <div className="space-y-2"><p role="alert" className="text-sm text-red-800">{errorMessage(error)}</p><button type="button" className={secondary} onClick={retry}>Retry</button></div>; }

function ContentBlock({ block }: { block: LessonBlock }) {
  if (block.type === "IMAGE") {
    let src = block.content;
    let alt = `Lesson illustration ${block.order + 1}`;
    try { const image = JSON.parse(block.content) as { url?: unknown; alt?: unknown }; if (typeof image.url === "string") src = image.url; if (typeof image.alt === "string") alt = image.alt; } catch { /* Existing media blocks store the URL directly. */ }
    if (src.length > 2048 || !isSafeMediaUrl(src)) return <p className="text-sm text-[#5d7061]">Image unavailable.</p>;
    return <figure><img className="h-auto max-h-[34rem] max-w-full rounded-xl object-contain" src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; const fallback = event.currentTarget.nextElementSibling; if (fallback) fallback.removeAttribute("hidden"); }} /><figcaption hidden className="text-sm text-[#5d7061]">Image unavailable.</figcaption></figure>;
  }
  if (block.type === "AUDIO") return isSafeMediaUrl(block.content) ? <audio className="w-full" controls preload="none" src={block.content}>Audio is not supported by your browser.</audio> : <p className="text-sm text-[#5d7061]">Audio unavailable.</p>;
  if (block.type === "VIDEO") return isSafeMediaUrl(block.content) ? <video className="w-full rounded-xl" controls preload="metadata" src={block.content}>Video is not supported by your browser.</video> : <p className="text-sm text-[#5d7061]">Video unavailable.</p>;
  return <div className="space-y-5">{block.content.split(/\n\s*\n/).filter((paragraph) => paragraph.trim()).map((paragraph, index) => <p key={index} dir="auto" className="whitespace-pre-wrap break-words text-base leading-8">{paragraph}</p>)}</div>;
}

function LessonQuiz({ userId, lessonId, exercise }: { userId: string; lessonId: string; exercise: LessonExercise }) {
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [answerError, setAnswerError] = useState("");
  const start = useMutation({ mutationFn: () => startExerciseAttempt(lessonId, exercise.id), onSuccess: () => void queryClient.invalidateQueries({ queryKey: lessonKeys.attempts(userId) }) });
  const submit = useMutation({ mutationFn: (values: Array<{ questionId: string; answer: unknown }>) => submitExerciseAttempt(start.data!.id, values), onSuccess: () => void queryClient.invalidateQueries({ queryKey: lessonKeys.attempts(userId) }) });
  const questions = start.data?.questions ?? [];
  const result = submit.data;
  if (!start.data) return <div className="rounded-xl border border-[#dce6db] p-5"><h4 className="font-semibold">{exercise.title}</h4>{exercise.description ? <p className="mt-2 text-sm text-[#5d7061]">{exercise.description}</p> : null}<button type="button" className={`${secondary} mt-4`} disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? "Loading questions…" : "Start questions"}</button>{start.error ? <p className="mt-3 text-sm text-red-800" role="alert">{errorMessage(start.error)}</p> : null}</div>;
  const allAnswered = questions.length > 0 && questions.every((question) => { const value = answers[question.id]; return Object.hasOwn(answers, question.id) && !(typeof value === "string" && !value.trim()); });
  return <form className="space-y-6" onSubmit={(event) => {
    event.preventDefault(); setAnswerError("");
    try { const values = questions.map((question) => ({ questionId: question.id, answer: question.metadata.pairs && typeof answers[question.id] === "string" ? JSON.parse(answers[question.id] as string) as unknown : answers[question.id] })); submit.mutate(values); } catch { setAnswerError("Check the matching answer format before submitting."); }
  }}>
    {result ? <div className="rounded-xl bg-[#f0f6ef] p-5" role="status"><p className="font-semibold">{result.correctAnswers} of {result.totalQuestions} correct · {result.score}%</p><p className="mt-1 text-sm text-[#5d7061]">Your answers are saved. Review them below or try again.</p></div> : null}
    <fieldset disabled={submit.isPending || !!result} className="m-0 min-w-0 space-y-6 border-0 p-0">{questions.map((question, index) => <div key={question.id}><QuestionInput question={question} index={index} value={answers[question.id]} onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))} />{result ? <p className={`mt-2 text-sm font-medium ${result.answers.find((answer) => answer.questionId === question.id)?.isCorrect ? "text-[#306645]" : "text-red-800"}`}>{result.answers.find((answer) => answer.questionId === question.id)?.isCorrect ? "Correct" : "Review this question"}</p> : null}</div>)}</fieldset>
    {answerError || submit.error ? <p role="alert" className="text-sm text-red-800">{answerError || errorMessage(submit.error)}</p> : null}
    {result ? <button type="button" className={secondary} onClick={() => { start.reset(); submit.reset(); setAnswers({}); setAnswerError(""); }}>Try again</button> : <button type="submit" className={primary} disabled={!allAnswered || submit.isPending}>{submit.isPending ? "Checking…" : "Check answers"}</button>}
  </form>;
}

function QuestionInput({ question, index, value, onChange }: { question: ExerciseQuestion; index: number; value: unknown; onChange: (value: unknown) => void }) {
  const options = Array.isArray(question.metadata.options) ? question.metadata.options : [];
  return <fieldset className="m-0 min-w-0 border-0 p-0"><legend className="mb-3 break-words text-base leading-7 font-medium">{index + 1}. {question.prompt}</legend>{typeof question.metadata.instruction === "string" ? <p className="mb-3 text-sm text-[#5d7061]">{question.metadata.instruction}</p> : null}{typeof question.metadata.audioUrl === "string" && isSafeMediaUrl(question.metadata.audioUrl) ? <audio className="mb-4 w-full" controls preload="none" src={question.metadata.audioUrl} /> : null}{options.length ? <div className="grid min-w-0 gap-3 sm:grid-cols-2">{options.map((option, optionIndex) => { const selected = value !== undefined && JSON.stringify(value) === JSON.stringify(option); return <label key={optionIndex} className={`flex min-h-12 min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm leading-6 transition-colors focus-within:ring-2 focus-within:ring-[#39734f] ${selected ? "border-[#39734f] bg-[#eff6ee]" : "border-[#dce6db] bg-white hover:border-[#96b39b]"}`}><input type="radio" className="mt-1 size-4 shrink-0 accent-[#306645]" name={`question-${question.id}`} checked={selected} onChange={() => onChange(option)} /><span className="min-w-0 break-words">{typeof option === "string" ? option : JSON.stringify(option)}</span></label>; })}</div> : <label className="block text-sm text-[#5d7061]">{question.metadata.pairs ? "Your matches (JSON)" : "Your answer"}<textarea className="mt-2 min-h-24 w-full rounded-xl border border-[#cbd9ce] bg-white px-3 py-3 text-base text-[#233d30] focus:border-[#39734f] focus:outline-none focus:ring-2 focus:ring-[#dceadf]" value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.target.value)} required /></label>}</fieldset>;
}
