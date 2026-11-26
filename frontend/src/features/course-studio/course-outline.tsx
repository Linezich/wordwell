"use client";

import { useState, type FormEvent } from "react";
import { errorMessage } from "../../shared/api/http";
import type { User } from "../auth/types";
import * as api from "./api";

const button = "min-h-11 rounded-lg border border-[#cbd9ce] bg-white px-3 py-2 text-sm font-medium text-[#294a37] hover:bg-[#f1f6f0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#39734f] disabled:cursor-not-allowed disabled:opacity-45";
const primary = "min-h-11 rounded-lg bg-[#306645] px-4 py-2 text-sm font-semibold text-white hover:bg-[#254e36] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#39734f] disabled:opacity-45";
const input = "min-h-11 w-full min-w-0 rounded-lg border border-[#cbd9ce] bg-white px-3 py-2 text-base text-[#233d30] focus:border-[#39734f] focus:outline-none focus:ring-2 focus:ring-[#dceadf]";

type Kind = "course" | "chapter" | "lesson";
type Draft = { kind: Kind; id?: string; title: string; description: string; level: string };
type Props = {
  user: User; courses: api.StudioCourse[]; chapters: api.StudioModule[]; lessons: api.StudioLesson[];
  courseId: string; chapterId: string; lessonId: string; owner: boolean; editor: boolean;
  loading: { courses: boolean; chapters: boolean; lessons: boolean };
  beforeNavigate: () => boolean;
  selectCourse: (id: string) => void; selectChapter: (id: string) => void; selectLesson: (id: string) => void;
  reloadCourses: () => Promise<void>; reloadChapters: () => Promise<void>; reloadLessons: () => Promise<void>;
};

export function CourseOutline(props: Props) {
  const { user, courses, chapters, lessons, courseId, chapterId, lessonId, owner, editor, loading } = props;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const allowed = (permission: string) => user.permissions?.includes(permission) ?? false;
  const admin = user.roles?.some((role) => ["ADMIN", "SUPER_ADMIN"].includes(role)) ?? false;
  const managesCourse = owner || editor || admin;
  const course = courses.find((item) => item.id === courseId);
  const chapter = chapters.find((item) => item.id === chapterId);
  const lesson = lessons.find((item) => item.id === lessonId);
  const canPublishChapter = (owner || admin) && allowed("course.module.edit");
  const canPublishCourse = !!course && allowed("course.view") && (owner || allowed("course.publish"));

  async function run(action: () => Promise<unknown>, reload: () => Promise<void>, message: string) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); setNotice(message); try { await reload(); } catch { setError("The change was saved, but the outline could not refresh. Use Refresh outline."); } return true; }
    catch (cause) { setError(errorMessage(cause)); return false; }
    finally { setBusy(false); }
  }
  function open(kind: Kind, item?: { id: string; title: string; description?: string | null; level?: string | null }) {
    setDraft({ kind, id: item?.id, title: item?.title ?? "", description: item?.description ?? "", level: item?.level ?? "A1" });
    setError(""); setNotice("");
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!draft || (!draft.id && !props.beforeNavigate())) return;
    const fields = { title: draft.title.trim(), description: draft.description.trim() };
    let createdId = "";
    const success = await run(async () => {
      if (draft.kind === "course") {
        const value = draft.id ? await api.updateStudioCourse(draft.id, { ...fields, level: draft.level }) : await api.createStudioCourse({ ...fields, level: draft.level });
        if (!draft.id) createdId = value.id;
      } else if (draft.kind === "chapter") {
        const value = draft.id ? await api.updateCourseModule(draft.id, fields) : await api.createCourseModule(courseId, { ...fields, order: Math.max(0, ...chapters.map((item) => item.order)) + 1 });
        if (!draft.id) createdId = value.id;
      } else {
        const value = draft.id ? await api.updateStudioLesson(draft.id, fields) : await api.createStudioLesson(chapterId, { ...fields, order: Math.max(0, ...lessons.map((item) => item.order)) + 1 });
        if (!draft.id) createdId = value.id;
      }
    }, async () => {
      if (draft.kind === "course") { await props.reloadCourses(); if (createdId) props.selectCourse(createdId); }
      if (draft.kind === "chapter") { await props.reloadChapters(); if (createdId) props.selectChapter(createdId); }
      if (draft.kind === "lesson") { await props.reloadLessons(); if (createdId) props.selectLesson(createdId); }
    }, `${draft.kind === "chapter" ? "Chapter" : draft.kind === "lesson" ? "Lesson" : "Course"} ${draft.id ? "updated" : "created"}.`);
    if (success) setDraft(null);
  }
  async function move(kind: "chapter" | "lesson", id: string, direction: "up" | "down", neighbor: string) {
    await run(() => kind === "chapter" ? api.moveStudioChapter(id, direction, neighbor) : api.moveStudioLesson(id, direction, neighbor), kind === "chapter" ? props.reloadChapters : props.reloadLessons, `${kind === "chapter" ? "Chapter" : "Lesson"} moved ${direction}.`);
  }
  function select(kind: Kind, id: string) {
    if (id === (kind === "course" ? courseId : kind === "chapter" ? chapterId : lessonId)) return;
    if (busy || !props.beforeNavigate()) return;
    setDraft(null); setError(""); setNotice("");
    if (kind === "course") props.selectCourse(id);
    else if (kind === "chapter") props.selectChapter(id);
    else props.selectLesson(id);
  }
  return <section className="min-w-0 space-y-5 text-[#233d30]" aria-label="Course structure manager">
    <div className="rounded-xl bg-[#eff5ed] px-4 py-4 sm:px-5"><h3 className="text-base font-semibold">Course → Chapter → Lesson</h3><p className="mt-2 max-w-3xl text-sm leading-6 text-[#52675a]">A <strong>course</strong> is the full learning path. A <strong>chapter</strong> (called a module in the backend) groups related lessons. Each <strong>lesson</strong> contains text, rules, and optional questions.</p></div>
    <div className="flex flex-wrap items-end gap-3"><label className="min-w-0 flex-1 basis-60 space-y-2"><span className="text-sm font-semibold">Course</span><select className={input} value={courseId} disabled={busy || loading.courses} onChange={(event) => select("course", event.target.value)}><option value="">{loading.courses ? "Loading courses…" : "Choose a course"}</option>{courses.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.status.toLowerCase()}</option>)}</select></label>{allowed("course.create") ? <button type="button" className={primary} disabled={busy || loading.courses} onClick={() => open("course")}>New course</button> : null}{course && managesCourse && allowed("course.edit") ? <button type="button" className={button} disabled={busy} onClick={() => open("course", course)}>Edit course</button> : null}<button type="button" className={button} disabled={busy} onClick={() => void run(async () => { await props.reloadCourses(); if (courseId) await props.reloadChapters(); if (chapterId) await props.reloadLessons(); }, async () => {}, "Outline refreshed.")}>Refresh outline</button></div>
    {draft ? <form onSubmit={(event) => void save(event)} className="space-y-4 rounded-xl border border-[#cbd9ce] bg-[#fafcf8] p-4 sm:p-5" aria-label={`${draft.id ? "Edit" : "New"} ${draft.kind}`}><h4 className="font-semibold">{draft.id ? "Edit" : "New"} {draft.kind}</h4><fieldset disabled={busy} className="m-0 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-2"><label className="space-y-2 text-sm font-medium">Title<input autoFocus required minLength={draft.kind === "course" ? 3 : 1} maxLength={200} className={input} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder={draft.kind === "chapter" ? "For example: Daily routines" : draft.kind === "lesson" ? "For example: Asking simple questions" : "For example: Everyday English"} /></label>{draft.kind === "course" ? <label className="space-y-2 text-sm font-medium">Level<input className={input} maxLength={50} value={draft.level} onChange={(event) => setDraft({ ...draft, level: event.target.value })} /></label> : null}<label className="space-y-2 text-sm font-medium sm:col-span-2">Short description<textarea rows={2} maxLength={2000} className={input} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label></fieldset><div className="flex flex-wrap gap-2"><button className={primary} disabled={busy}>{busy ? "Saving…" : draft.id ? "Save details" : `Create ${draft.kind}`}</button><button type="button" className={button} disabled={busy} onClick={() => setDraft(null)}>Cancel</button></div></form> : null}
    {error ? <p role="alert" className="text-sm text-red-800">{error}</p> : null}{notice ? <p role="status" className="text-sm text-[#306645]">{notice}</p> : null}
    {course ? <>
      {!managesCourse && !loading.chapters ? <p className="text-sm text-[#52675a]">You can browse this course. Its owner or an editor manages the content.</p> : null}
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <section className="min-w-0 rounded-xl border border-[#dce6db] bg-white p-4" aria-labelledby="outline-chapters"><div className="flex flex-wrap items-center justify-between gap-2"><h4 id="outline-chapters" className="text-base font-semibold">Chapters <span className="text-sm font-normal text-[#52675a]">({chapters.length})</span></h4>{managesCourse && allowed("course.module.create") ? <button type="button" className={button} disabled={busy || loading.chapters} onClick={() => open("chapter")}>Add chapter</button> : null}</div><p className="mt-2 text-sm leading-6 text-[#52675a]">Choose a chapter to manage its lessons. Use the arrows to change the order.</p>{loading.chapters ? <p role="status" className="py-5 text-sm">Loading chapters…</p> : chapters.length ? <ol className="mt-3 max-h-80 overflow-y-auto divide-y divide-[#e5ebe3]">{chapters.map((item, index) => <li key={item.id} className="flex min-w-0 items-center gap-2 py-2"><button type="button" className={`min-h-12 min-w-0 flex-1 rounded-lg px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-[#39734f] ${item.id === chapterId ? "bg-[#edf4eb]" : "hover:bg-[#f7faf4]"}`} aria-pressed={item.id === chapterId} disabled={busy} onClick={() => select("chapter", item.id)}><span className="block break-words text-sm font-semibold">{index + 1}. {item.title}</span><span className="mt-1 block text-xs text-[#52675a]">{item.status.toLowerCase()}</span></button>{managesCourse && allowed("course.module.edit") ? <OrderButtons title={item.title} busy={busy} first={index === 0} last={index === chapters.length - 1} up={() => void move("chapter", item.id, "up", chapters[index - 1].id)} down={() => void move("chapter", item.id, "down", chapters[index + 1].id)} /> : null}</li>)}</ol> : <p className="mt-4 rounded-lg border border-dashed border-[#cbd9ce] p-4 text-sm leading-6 text-[#52675a]">No chapters yet. Add a chapter, then add its first lesson.</p>}{chapter && managesCourse ? <div className="mt-4 flex flex-wrap gap-2 border-t border-[#e5ebe3] pt-4">{allowed("course.module.edit") ? <button type="button" className={button} disabled={busy} onClick={() => open("chapter", chapter)}>Edit chapter</button> : null}{(owner || admin) && allowed("course.module.delete") ? <button type="button" className={button} disabled={busy || loading.lessons || lessons.length > 0} title={lessons.length ? "Delete the chapter’s lessons first. Lessons with learner attempts are protected." : "Delete this empty chapter"} onClick={() => { if (props.beforeNavigate() && window.confirm(`Delete the empty chapter “${chapter.title}”?`)) void run(() => api.deleteCourseModule(chapter.id), props.reloadChapters, "Empty chapter deleted."); }}>Delete empty chapter</button> : null}</div> : null}</section>
        <section className="min-w-0 rounded-xl border border-[#dce6db] bg-white p-4" aria-labelledby="outline-lessons"><div className="flex flex-wrap items-center justify-between gap-2"><h4 id="outline-lessons" className="text-base font-semibold">Lessons <span className="text-sm font-normal text-[#52675a]">({lessons.length})</span></h4>{chapter && managesCourse && allowed("lesson.create") ? <button type="button" className={button} disabled={busy || loading.lessons} onClick={() => open("lesson")}>Add lesson</button> : null}</div><p className="mt-2 break-words text-sm leading-6 text-[#52675a]">{chapter ? `${chapter.title} · Select a lesson to open its editor below.` : "Choose a chapter first."}</p>{loading.lessons ? <p role="status" className="py-5 text-sm">Loading lessons…</p> : lessons.length ? <ol className="mt-3 max-h-80 overflow-y-auto divide-y divide-[#e5ebe3]">{lessons.map((item, index) => <li key={item.id} className="flex min-w-0 items-center gap-2 py-2"><button type="button" className={`min-h-12 min-w-0 flex-1 rounded-lg px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-[#39734f] ${item.id === lessonId ? "bg-[#edf4eb]" : "hover:bg-[#f7faf4]"}`} aria-pressed={item.id === lessonId} disabled={busy} onClick={() => select("lesson", item.id)}><span className="block break-words text-sm font-semibold">{index + 1}. {item.title}</span><span className="mt-1 block text-xs text-[#52675a]">{item.status.toLowerCase()}</span></button>{managesCourse && allowed("lesson.edit") ? <OrderButtons title={item.title} busy={busy} first={index === 0} last={index === lessons.length - 1} up={() => void move("lesson", item.id, "up", lessons[index - 1].id)} down={() => void move("lesson", item.id, "down", lessons[index + 1].id)} /> : null}</li>)}</ol> : chapter && !loading.chapters ? <p className="mt-4 rounded-lg border border-dashed border-[#cbd9ce] p-4 text-sm leading-6 text-[#52675a]">This chapter has no lessons. Add one, then write its text and rules below.</p> : null}{lesson && managesCourse ? <div className="mt-4 flex flex-wrap gap-2 border-t border-[#e5ebe3] pt-4">{allowed("lesson.edit") ? <button type="button" className={button} disabled={busy} onClick={() => open("lesson", lesson)}>Edit lesson details</button> : null}{(owner || admin) && allowed("lesson.delete") ? <button type="button" className={button} disabled={busy} onClick={() => { if (props.beforeNavigate() && window.confirm(`Delete “${lesson.title}”? Lessons with learner attempts cannot be deleted.`)) void run(() => api.deleteStudioLesson(lesson.id), props.reloadLessons, "Lesson deleted."); }}>Delete lesson</button> : null}</div> : null}</section>
      </div>
      <section className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[#dce6db] p-4" aria-label="Publishing checklist"><div className="min-w-0 flex-1"><h4 className="font-semibold">What learners can see</h4><ul className="mt-2 space-y-1 text-sm leading-6 text-[#52675a]"><li>Course: {course.status === "PUBLISHED" ? "Published" : "Draft — publish the course"} · {course.visibility?.toLowerCase() ?? "public"}</li><li>Chapter: {chapter ? chapter.status === "PUBLISHED" ? "Published" : "Draft — publish this chapter" : "Select or create a chapter"}</li><li>Lesson: {lesson ? lesson.status === "PUBLISHED" ? "Published" : "Draft — use Save & publish in the editor below" : "Select or create a lesson"}</li></ul><p className="mt-2 text-sm leading-6 text-[#52675a]">All three must be published. Enrollment and course access rules still apply.</p></div><div className="flex flex-wrap gap-2">{course.status === "DRAFT" && canPublishCourse ? <button type="button" className={button} disabled={busy} onClick={() => void run(() => api.publishStudioCourse(course.id), props.reloadCourses, "Course published. Check the chapter and lesson statuses too.")}>Publish course</button> : null}{chapter?.status === "DRAFT" && canPublishChapter ? <button type="button" className={button} disabled={busy} onClick={() => void run(() => api.publishCourseModule(chapter.id), props.reloadChapters, "Chapter published. Publish its lessons when ready.")}>Publish chapter</button> : null}</div></section>
    </> : !loading.courses ? <p className="rounded-xl border border-dashed border-[#cbd9ce] p-5 text-sm leading-6 text-[#52675a]">Create a course to start. Then add a chapter and its first lesson.</p> : null}
  </section>;
}

function OrderButtons({ title, busy, first, last, up, down }: { title: string; busy: boolean; first: boolean; last: boolean; up: () => void; down: () => void }) {
  return <div className="flex shrink-0 flex-col gap-1"><button type="button" className="flex size-11 items-center justify-center rounded-lg text-[#48634f] hover:bg-[#edf4eb] focus-visible:outline-2 focus-visible:outline-[#39734f] disabled:opacity-30" disabled={busy || first} aria-label={`Move ${title} up`} onClick={up}>↑</button><button type="button" className="flex size-11 items-center justify-center rounded-lg text-[#48634f] hover:bg-[#edf4eb] focus-visible:outline-2 focus-visible:outline-[#39734f] disabled:opacity-30" disabled={busy || last} aria-label={`Move ${title} down`} onClick={down}>↓</button></div>;
}
