"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { errorMessage } from "../../../shared/api/http";
import type { User } from "../../auth/types";
import { enrollInCourse, getCourseModules, getCourses, getLessons, getMyCourses, getMyLessonProgress, getMyExerciseAttempts, lessonKeys, type Lesson } from "../api";
import { LessonReader } from "./lesson-reader";

const button = "min-h-11 rounded-xl border border-[#cbd9ce] bg-white px-4 py-2.5 text-sm font-medium text-[#294a37] hover:bg-[#f1f6f0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#39734f] disabled:opacity-50";

export function LessonsBrowser({ user, onOpenLesson }: { user: User; onOpenLesson?: (lesson: Lesson) => void }) {
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [selectedChapter, setSelectedChapter] = useState<string | null>(null);
  const coursesQuery = useQuery({ queryKey: lessonKeys.courses(user.id), queryFn: ({ signal }) => getCourses(signal) });
  const enrollmentsQuery = useQuery({ queryKey: lessonKeys.enrollments(user.id), queryFn: ({ signal }) => getMyCourses(signal) });
  const progressQuery = useQuery({ queryKey: lessonKeys.myProgress(user.id), queryFn: ({ signal }) => getMyLessonProgress(signal) });
  const attemptsQuery = useQuery({ queryKey: lessonKeys.attempts(user.id), queryFn: ({ signal }) => getMyExerciseAttempts(signal) });
  const courses = coursesQuery.data ?? [];
  const courseId = courses.some((course) => course.id === selectedCourse) ? selectedCourse! : courses[0]?.id ?? null;
  const chaptersQuery = useQuery({ queryKey: lessonKeys.modules(user.id, courseId ?? "none"), queryFn: ({ signal }) => getCourseModules(courseId!, signal), enabled: !!courseId, retry: false });
  const chapters = chaptersQuery.data ?? [];
  const chapterId = chapters.some((chapter) => chapter.id === selectedChapter) ? selectedChapter! : chapters[0]?.id ?? null;
  const lessonsQuery = useQuery({ queryKey: lessonKeys.lessons(user.id, chapterId ?? "none"), queryFn: ({ signal }) => getLessons(chapterId!, signal), enabled: !!chapterId });
  const lessons = lessonsQuery.data ?? [];
  const course = courses.find((item) => item.id === courseId);
  const chapter = chapters.find((item) => item.id === chapterId);
  const enrolled = enrollmentsQuery.data?.some((item) => item.courseId === courseId && item.status === "ACTIVE") ?? false;

  if (selectedLesson) {
    const index = lessons.findIndex((lesson) => lesson.id === selectedLesson.id);
    const nextLesson = index >= 0 ? lessons[index + 1] : undefined;
    return <LessonReader key={selectedLesson.id} userId={user.id} lesson={selectedLesson} courseTitle={course?.title} moduleTitle={chapter?.title} onBack={() => setSelectedLesson(null)} nextLesson={nextLesson} onNext={() => { if (nextLesson) { setSelectedLesson(nextLesson); onOpenLesson?.(nextLesson); } }} />;
  }
  function openLesson(lesson: Lesson) { setSelectedLesson(lesson); onOpenLesson?.(lesson); window.scrollTo({ top: 0, behavior: "instant" }); }
  const completed = lessons.filter((lesson) => progressQuery.data?.some((entry) => entry.lessonId === lesson.id && entry.completed)).length;
  const next = lessons.find((lesson) => !progressQuery.data?.some((entry) => entry.lessonId === lesson.id && entry.completed));
  return <section className="mx-auto w-full min-w-0 max-w-5xl space-y-6 text-[#233d30]" aria-labelledby="lessons-heading">
    <header><h2 id="lessons-heading" className="text-2xl font-semibold">Lessons</h2><p className="mt-2 text-sm leading-6 text-[#52675a]">Choose a course, open a chapter, and read a lesson. Each lesson has text, useful rules, and sometimes a few questions.</p></header>
    {coursesQuery.isPending ? <p role="status" className="py-6 text-sm">Loading courses…</p> : coursesQuery.error ? <LoadError error={coursesQuery.error} retry={() => void coursesQuery.refetch()} /> : !courses.length ? <div className="rounded-2xl border border-dashed border-[#cbd9ce] p-6"><h3 className="font-semibold">No courses available yet</h3><p className="mt-2 text-sm leading-6 text-[#52675a]">Published courses you can access will appear here. A course owner can add chapters and lessons in Course studio.</p></div> : <>
      <section className="min-w-0 rounded-2xl border border-[#dce6db] bg-white p-5" aria-label="Choose a course"><label className="block space-y-2"><span className="text-sm font-semibold">Course</span><select className="min-h-12 w-full min-w-0 rounded-xl border border-[#cbd9ce] bg-white px-3 py-2 text-base focus:outline-2 focus:outline-[#39734f]" value={courseId ?? ""} onChange={(event) => { setSelectedCourse(event.target.value); setSelectedChapter(null); }}>{courses.map((item) => <option key={item.id} value={item.id}>{item.title}{item.level ? ` · ${item.level}` : ""}{item.status !== "PUBLISHED" ? " · Draft preview" : ""}</option>)}</select></label>{course?.description ? <p className="mt-3 break-words text-sm leading-7 text-[#52675a]">{course.description}</p> : null}{enrolled ? <p className="mt-3 text-sm font-medium text-[#306645]">You’re enrolled</p> : null}</section>
      {chaptersQuery.isPending ? <p role="status" className="py-4 text-sm">Loading chapters…</p> : chaptersQuery.error ? <div className="rounded-xl border border-[#dce6db] bg-white p-5"><p className="text-sm leading-6 text-[#52675a]">{errorMessage(chaptersQuery.error)}</p>{courseId && !enrolled ? <EnrollmentAction userId={user.id} courseId={courseId} /> : <button type="button" className={`${button} mt-3`} onClick={() => void chaptersQuery.refetch()}>Retry loading chapters</button>}</div> : !chapters.length ? <p className="rounded-xl border border-dashed border-[#cbd9ce] p-5 text-sm text-[#52675a]">This course has no published chapters yet.</p> : <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <section className="min-w-0 rounded-2xl border border-[#dce6db] bg-white p-5" aria-labelledby="chapters-heading"><h3 id="chapters-heading" className="text-lg font-semibold">Chapters</h3><p className="mt-1 text-sm leading-6 text-[#52675a]">A chapter groups lessons on one topic.</p><ol className="mt-4 divide-y divide-[#e5ebe3]">{chapters.map((item, index) => <li key={item.id} className="py-2"><button type="button" aria-pressed={chapterId === item.id} onClick={() => setSelectedChapter(item.id)} className={`min-h-12 w-full min-w-0 rounded-xl px-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-[#39734f] ${chapterId === item.id ? "bg-[#edf4eb]" : "hover:bg-[#f7faf4]"}`}><span className="text-xs text-[#52675a]">Chapter {index + 1}{item.status !== "PUBLISHED" ? " · Draft" : ""}</span><strong className="mt-1 block break-words text-sm leading-6">{item.title}</strong>{item.description ? <span className="mt-1 block break-words text-sm leading-6 text-[#52675a]">{item.description}</span> : null}</button></li>)}</ol></section>
        <section className="min-w-0 rounded-2xl border border-[#dce6db] bg-white p-5" aria-labelledby="chapter-lessons-heading"><h3 id="chapter-lessons-heading" className="break-words text-lg font-semibold">{chapter?.title ?? "Lessons"}</h3>{lessonsQuery.isPending ? <p role="status" className="py-5 text-sm">Loading lessons…</p> : lessonsQuery.error ? <LoadError error={lessonsQuery.error} retry={() => void lessonsQuery.refetch()} /> : !lessons.length ? <p className="mt-4 text-sm leading-6 text-[#52675a]">No published lessons in this chapter yet.</p> : <>
          <p className="mt-2 text-sm text-[#52675a]">{progressQuery.isPending ? "Loading your progress…" : progressQuery.error ? "Progress could not be loaded." : `${completed} of ${lessons.length} lessons complete`}</p>{progressQuery.error ? <button type="button" className={`${button} mt-2`} onClick={() => void progressQuery.refetch()}>Retry progress</button> : <progress className="mt-3 h-2 w-full accent-[#39734f]" aria-label="Chapter progress" value={completed} max={lessons.length} />}{next && !progressQuery.isPending && !progressQuery.error ? <button type="button" className="mt-4 min-h-11 rounded-xl bg-[#306645] px-4 py-3 text-sm font-semibold text-white hover:bg-[#254e36] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#39734f]" onClick={() => openLesson(next)}>{completed ? "Continue chapter" : "Start chapter"} <span aria-hidden="true">→</span></button> : null}
          <ol className="mt-5 divide-y divide-[#e5ebe3]">{lessons.map((lesson, index) => { const progress = progressQuery.data?.find((entry) => entry.lessonId === lesson.id); return <li key={lesson.id}><button type="button" className="flex min-h-16 w-full min-w-0 items-start justify-between gap-3 rounded-lg px-2 py-4 text-left hover:bg-[#f7faf4] focus-visible:outline-2 focus-visible:outline-[#39734f]" onClick={() => openLesson(lesson)}><span className="min-w-0"><span className="text-xs text-[#52675a]">Lesson {index + 1}{progress?.completed ? " · Completed" : progress?.progress ? ` · ${progress.progress}%` : ""}{lesson.status !== "PUBLISHED" ? " · Draft" : ""}</span><strong className="mt-1 block break-words text-base leading-6">{lesson.title}</strong>{lesson.description ? <span className="mt-1 block break-words text-sm leading-6 text-[#52675a]">{lesson.description}</span> : null}</span><span aria-hidden="true" className="pt-4 text-[#48634f]">→</span></button></li>; })}</ol>
        </>}</section>
      </div>}
    </>}
    <details className="rounded-xl border border-[#dce6db] bg-white px-5 py-2"><summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">My question attempts {attemptsQuery.data ? `(${attemptsQuery.data.length})` : ""}</summary>{attemptsQuery.isPending ? <p role="status" className="py-3 text-sm">Loading attempts…</p> : attemptsQuery.error ? <LoadError error={attemptsQuery.error} retry={() => void attemptsQuery.refetch()} /> : !attemptsQuery.data?.length ? <p className="py-3 text-sm text-[#52675a]">Your results will appear here after you try a lesson’s questions.</p> : <ol className="divide-y divide-[#e5ebe3]">{attemptsQuery.data.slice(0, 10).map((attempt) => <li key={attempt.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span>{attempt.status === "COMPLETED" ? `${attempt.correctAnswers ?? 0} of ${attempt.totalQuestions ?? 0} correct · ${attempt.score ?? 0}%` : "In progress"}</span><time className="text-xs text-[#52675a]" dateTime={attempt.createdAt}>{new Date(attempt.createdAt).toLocaleString()}</time></li>)}</ol>}</details>
  </section>;
}

function LoadError({ error, retry }: { error: unknown; retry: () => void }) { return <div className="space-y-3 py-4"><p role="alert" className="text-sm text-red-800">{errorMessage(error)}</p><button type="button" className={button} onClick={retry}>Retry</button></div>; }

function EnrollmentAction({ userId, courseId }: { userId: string; courseId: string }) {
  const queryClient = useQueryClient();
  const enroll = useMutation({ mutationFn: () => enrollInCourse(courseId), onSuccess: async () => { await Promise.all([queryClient.invalidateQueries({ queryKey: lessonKeys.enrollments(userId) }), queryClient.invalidateQueries({ queryKey: lessonKeys.modules(userId, courseId) })]); } });
  return <div className="mt-4 space-y-3"><p className="text-sm leading-6 text-[#52675a]">Enroll to open the chapters. Paid or private courses may require additional access.</p><button type="button" className={button} disabled={enroll.isPending} onClick={() => enroll.mutate()}>{enroll.isPending ? "Enrolling…" : "Enroll in this course"}</button>{enroll.error ? <p role="alert" className="text-sm text-red-800">{errorMessage(enroll.error)}</p> : null}</div>;
}
