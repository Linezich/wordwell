"use client";

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import type { User } from "../auth/types";
import { errorMessage } from "../../shared/api/http";
import { CourseOutline } from "./course-outline";
import { SimpleLessonEditor } from "./simple-lesson-editor";
import * as api from "./api";

function can(user: User, permission: string) { return user.permissions?.includes(permission) ?? false; }
function messageOf(error: unknown) { return errorMessage(error, "The request could not be completed."); }
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="studio-field"><span>{label}</span>{children}</label>; }

export function CourseStudio({ user }: { user: User }) {
  const [lessonDirty, setLessonDirty] = useState(false);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [loadingLessons, setLoadingLessons] = useState(false);
  const [courses, setCourses] = useState<api.StudioCourse[]>([]);
  const [courseId, setCourseId] = useState("");
  const [modules, setModules] = useState<api.StudioModule[]>([]);
  const [moduleId, setModuleId] = useState("");
  const [lessons, setLessons] = useState<api.StudioLesson[]>([]);
  const [lessonId, setLessonId] = useState("");
  const [blocks, setBlocks] = useState<Array<{ id: string; type: string; content: string; order: number }>>([]);
  const [exercises, setExercises] = useState<api.StudioExercise[]>([]);
  const [exerciseId, setExerciseId] = useState("");
  const [exerciseTypes, setExerciseTypes] = useState<api.ExerciseType[]>([]);
  const [members, setMembers] = useState<api.StudioMember[]>([]);
  const [membersLoadedFor, setMembersLoadedFor] = useState("");
  const [requests, setRequests] = useState<api.StudioRequest[]>([]);
  const [access, setAccess] = useState<{ visibility: string; type: string; planId?: string | null }>({ visibility: "PUBLIC", type: "FREE" });
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [questionCount, setQuestionCount] = useState(0);
  const [questions, setQuestions] = useState<Array<{ id: string; question: string; questionType: string; order: number; answerConfig: unknown; correctAnswer: unknown }>>([]);
  const [loadedQuestionsFor, setLoadedQuestionsFor] = useState("");
  const [recommendation, setRecommendation] = useState("");
  const course = courses.find((item) => item.id === courseId);
  const selectedModule = modules.find((item) => item.id === moduleId);
  const lesson = lessons.find((item) => item.id === lessonId);
  const exercise = exercises.find((item) => item.id === exerciseId);
  const owner = membersLoadedFor === courseId && members.some((item) => item.userId === user.id && item.role === "OWNER");
  const isCourseMember = membersLoadedFor === courseId && members.some((item) => item.userId === user.id);
  const mayEditCourse = can(user, "course.edit");
  const platformAdmin = user.roles?.some((role) => ["ADMIN", "SUPER_ADMIN"].includes(role)) ?? false;
  const editableCourse = owner || platformAdmin || (membersLoadedFor === courseId && members.some((member) => member.userId === user.id && member.role === "EDITOR"));
  const currentQuestionCount = loadedQuestionsFor === exerciseId ? questionCount : 0;

  function selectCourse(id: string) { setCourseId(id); setModules([]); setModuleId(""); setLessons([]); setLessonId(""); setBlocks([]); setExercises([]); setExerciseId(""); setMembers([]); setMembersLoadedFor(""); setRequests([]); }
  function selectChapter(id: string) { setModuleId(id); setLessons([]); setLessonId(""); setBlocks([]); setExercises([]); setExerciseId(""); }
  function selectLesson(id: string) { setLessonId(id); setBlocks([]); setExercises([]); setExerciseId(""); setQuestions([]); setQuestionCount(0); setLoadedQuestionsFor(""); }
  function beforeNavigate() { return !lessonDirty || window.confirm("Discard unsaved lesson changes?"); }
  async function refreshCourses() {
    const result = await api.listStudioCourses();
    setCourses(result);
    setCourseId((current) => result.some((item) => item.id === current) ? current : result[0]?.id ?? "");
  }
  async function refreshModules(id = courseId) {
    if (!id) { setModules([]); setModuleId(""); setLessons([]); setLessonId(""); setBlocks([]); setExercises([]); setExerciseId(""); return; }
    const result = await api.listCourseModules(id); setModules(result);
    setModuleId((current) => result.some((item) => item.id === current) ? current : result[0]?.id ?? "");
  }
  async function refreshLessons(id = moduleId) {
    if (!id) { setLessons([]); setLessonId(""); setBlocks([]); setExercises([]); setExerciseId(""); return; }
    const result = await api.listStudioLessons(id); setLessons(result);
    setLessonId((current) => result.some((item) => item.id === current) ? current : result[0]?.id ?? "");
  }
  async function refreshLessonAssets(id = lessonId, preferredExerciseId?: string) {
    if (!id) { setBlocks([]); setExercises([]); setExerciseId(""); setQuestions([]); setQuestionCount(0); setLoadedQuestionsFor(""); return; }
    const [nextBlocks, nextExercises] = await Promise.all([api.listLessonBlocks(id), api.listLessonExercises(id)]);
    setBlocks(nextBlocks); setExercises(nextExercises);
    setExerciseId((current) => preferredExerciseId && nextExercises.some((item) => item.id === preferredExerciseId)
      ? preferredExerciseId
      : nextExercises.some((item) => item.id === current) ? current : nextExercises[0]?.id ?? "");
  }
  async function perform(operation: () => Promise<unknown>, success: string, reload?: () => Promise<unknown>) {
    setBusy(true); setError(""); setNote("");
    try { await operation(); if (reload) await reload(); setNote(success); return true; }
    catch (cause) { setError(messageOf(cause)); return false; }
    finally { setBusy(false); }
  }
  useEffect(() => {
    let active = true;
    void api.listStudioCourses().then((result) => { if (!active) return; setCourses(result); if (result[0]) setCourseId((current) => current || result[0]!.id); }).catch((cause) => { if (active) setError(messageOf(cause)); }).finally(() => { if (active) setLoadingCourses(false); });
    void api.listExerciseTypes().then((result) => { if (active) setExerciseTypes(result); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!courseId) { setLoadingChapters(false); return; }
    let active = true;
    setLoadingChapters(true);
    void api.listCourseModules(courseId).then((result) => { if (!active) return; setModules(result); setModuleId((current) => result.some((item) => item.id === current) ? current : result[0]?.id ?? ""); }).catch((cause) => { if (active) setError(messageOf(cause)); }).finally(() => { if (active) setLoadingChapters(false); });
    if (can(user, "course.view")) {
      void api.listCourseMembers(courseId).then((result) => { if (active) { setMembers(result); setMembersLoadedFor(courseId); } }).catch(() => { if (active) { setMembers([]); setMembersLoadedFor(courseId); } });
      void api.listCourseRequests(courseId).then((result) => { if (active) setRequests(result); }).catch(() => { if (active) setRequests([]); });
    }
    if (owner) void api.getCourseAccess(courseId).then((result) => { if (active) setAccess({ visibility: result.visibility, type: result.accessRule?.type ?? "FREE", planId: result.accessRule?.planId ?? "" }); }).catch(() => undefined);
    return () => { active = false; };
  }, [courseId, user, mayEditCourse, owner]);
  useEffect(() => { if (!moduleId) { setLoadingLessons(false); return; } let active = true; setLoadingLessons(true); setLessons([]); setLessonId(""); void api.listStudioLessons(moduleId).then((result) => { if (!active) return; setLessons(result); setLessonId((current) => result.some((item) => item.id === current) ? current : result[0]?.id ?? ""); }).catch((cause) => { if (active) setError(messageOf(cause)); }).finally(() => { if (active) setLoadingLessons(false); }); return () => { active = false; }; }, [moduleId]);
  useEffect(() => { if (!lessonId) return; let active = true; void Promise.all([api.listLessonBlocks(lessonId), api.listLessonExercises(lessonId)]).then(([nextBlocks, nextExercises]) => { if (!active) return; setBlocks(nextBlocks); setExercises(nextExercises); setExerciseId((current) => nextExercises.some((item) => item.id === current) ? current : nextExercises[0]?.id ?? ""); }).catch((cause) => { if (active) setError(messageOf(cause)); }); return () => { active = false; }; }, [lessonId]);
  useEffect(() => { if (!exerciseId) return; let active = true; void api.listExerciseQuestions(exerciseId).then((result) => { if (active) { setQuestions(result); setQuestionCount(result.length); setLoadedQuestionsFor(exerciseId); } }).catch(() => { if (active) { setQuestionCount(0); setLoadedQuestionsFor(exerciseId); } }); return () => { active = false; }; }, [exerciseId]);

  const visibleRequests = useMemo(() => requests.filter((item) => item.status === "PENDING"), [requests]);
  function submit(event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<unknown>, success: string, reload?: () => Promise<unknown>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    void perform(() => action(data), success, reload).then((succeeded) => { if (succeeded) form.reset(); });
  }

  return <section className="panel admin-panel course-studio" data-ui="course-studio" aria-labelledby="course-studio-heading">
    <header><h2 id="course-studio-heading" className="text-2xl font-semibold text-[#233d30]">Course studio</h2><p className="mt-2 text-sm leading-6 text-[#52675a]">Organize a course into chapters, write its lessons, and publish when ready.</p></header>
    {error ? <p className="admin-error" role="alert">{error}</p> : null}{note ? <p className="studio-success" role="status">{note}</p> : null}
    <CourseOutline user={user} courses={courses} chapters={modules} lessons={lessons} courseId={courseId} chapterId={moduleId} lessonId={lessonId} owner={owner} editor={membersLoadedFor === courseId && members.some((member) => member.userId === user.id && member.role === "EDITOR")} loading={{ courses: loadingCourses, chapters: loadingChapters, lessons: loadingLessons }} beforeNavigate={beforeNavigate} selectCourse={selectCourse} selectChapter={selectChapter} selectLesson={selectLesson} reloadCourses={refreshCourses} reloadChapters={() => refreshModules(courseId)} reloadLessons={() => refreshLessons(moduleId)} />

    {lesson && editableCourse && can(user, "lesson.edit") ? <SimpleLessonEditor key={lesson.id} lessonId={lesson.id} userId={user.id} title={lesson.title} canPublish={owner || can(user, "lesson.publish")} canEditQuestions={owner || (can(user, "exercise.edit") && can(user, "exercise.create"))} canPublishQuestions={owner || can(user, "exercise.publish")} onDirtyChange={setLessonDirty} onSaved={async () => { await refreshLessons(moduleId); await refreshLessonAssets(lesson.id); }} /> : <p className="text-sm text-[#52675a]">Select a lesson in the outline above to write its text and rules.</p>}
    <details className="min-w-0"><summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-[#294a37]">Media, advanced exercises & course access</summary>
    <div className="studio-columns">
      {lesson ? <section className="studio-section"><h3>Additional media & vocabulary</h3>
          {can(user, "lesson.edit") ? <><h4>Lesson material</h4><form className="studio-form" onSubmit={(event) => submit(event, (data) => api.createLessonBlock(lesson.id, { type: String(data.get("type") ?? "TEXT"), content: String(data.get("content") ?? ""), order: Number(data.get("order")) }), "Lesson block added.", () => refreshLessonAssets(lesson.id))}><Field label="Block type"><select name="type"><option>TEXT</option><option>IMAGE</option><option>VIDEO</option><option>AUDIO</option><option>VOCABULARY_LIST</option></select></Field><Field label="Content"><textarea name="content" required rows={2} /></Field><Field label="Position"><input name="order" type="number" min="0" defaultValue={blocks.length} /></Field><button className="button button-quiet button-small" disabled={busy}>Add block</button></form><ul className="studio-list">{blocks.map((item) => <li key={item.id}><strong>{item.order}. {item.type}</strong><span>{item.content}</span></li>)}</ul>
            <form className="studio-form studio-inline-form" onSubmit={(event) => submit(event, (data) => api.attachLessonWord(lesson.id, { wordId: String(data.get("wordId") ?? ""), order: Number(data.get("order")) }), "Vocabulary attached.", () => refreshLessonAssets(lesson.id))}><Field label="Vocabulary word ID"><input name="wordId" required /></Field><Field label="Position"><input name="order" type="number" min="0" defaultValue="0" /></Field><button className="button button-quiet button-small" disabled={busy}>Attach word</button></form></> : null}
      </section> : null}

      <section className="studio-section">
        <h3>Exercises</h3>
        {lesson && exercises.length ? <Field label="Exercise"><select value={exerciseId} onChange={(event) => { setExerciseId(event.target.value); setQuestions([]); setQuestionCount(0); setLoadedQuestionsFor(""); }}><option value="">Choose an exercise</option>{exercises.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.status}</option>)}</select></Field> : null}
        {lesson && can(user, "exercise.create") ? <form className="studio-form" onSubmit={(event) => {
          let createdId = "";
          submit(event, async (data) => {
          const type = String(data.get("type") ?? "MULTIPLE_CHOICE");
          const created = await api.createStudioExercise(lesson.id, { title: String(data.get("title") ?? ""), description: String(data.get("description") ?? ""), type, exerciseTypeCode: type, difficulty: String(data.get("difficulty") ?? "BEGINNER"), data: {} });
          createdId = created.id;
          return created;
        }, "Exercise created.", () => refreshLessonAssets(lesson.id, createdId));
        }}>
          <Field label="Title"><input name="title" required /></Field>
          <Field label="Exercise type"><select name="type">{exerciseTypes.map((item) => <option key={item.code} value={item.code}>{item.name || item.code}</option>)}</select></Field>
          <Field label="Difficulty"><input name="difficulty" defaultValue="BEGINNER" /></Field>
          <button className="button button-secondary button-small" disabled={busy}>Add exercise</button>
        </form> : null}
        {lesson && can(user, "exercise.edit") ? <form className="studio-form studio-inline-form" onSubmit={(event) => submit(event, (data) => api.attachExercise(lesson.id, String(data.get("exerciseId") ?? ""), Number(data.get("order"))), "Exercise attached to lesson.", () => refreshLessonAssets(lesson.id))}>
          <Field label="Existing exercise ID"><input name="exerciseId" required /></Field>
          <Field label="Position"><input name="order" type="number" min="0" defaultValue={exercises.length} /></Field>
          <button className="button button-quiet button-small" disabled={busy}>Attach existing</button>
        </form> : null}
        {exercise ? <>
          <div className="studio-selected"><strong>{exercise.title}</strong><span>{exercise.type} · {exercise.status} · {currentQuestionCount} questions</span></div>
          {can(user, "exercise.edit") ? <>
            <form className="studio-form studio-inline-form" onSubmit={(event) => submit(event, (data) => api.updateStudioExercise(exercise.id, { title: String(data.get("title") ?? ""), description: String(data.get("description") ?? ""), difficulty: String(data.get("difficulty") ?? "BEGINNER") }), "Exercise updated.", () => refreshLessonAssets(lessonId))}>
              <Field label="Edit title"><input name="title" required defaultValue={exercise.title} /></Field>
              <Field label="Description"><input name="description" defaultValue={exercise.description ?? ""} /></Field>
              <button className="button button-quiet button-small" disabled={busy}>Save</button>
            </form>
            <details className="studio-details">
              <summary>Questions and answer keys ({currentQuestionCount})</summary>
              <ul className="studio-list">{loadedQuestionsFor === exerciseId ? questions.map((item) => <li key={item.id}><strong>{item.order + 1}. {item.question}</strong><span>{item.questionType} · answer: {JSON.stringify(item.correctAnswer)}</span></li>) : <li><span>Loading questions…</span></li>}</ul>
              <form className="studio-form" onSubmit={(event) => submit(event, async (data) => {
                const answerConfig = JSON.parse(String(data.get("answerConfig") || "{}")) as Record<string, unknown>;
                const correctAnswer = JSON.parse(String(data.get("correctAnswer") || "null")) as unknown;
                await api.addExerciseQuestion(exercise.id, { question: String(data.get("question") ?? ""), questionType: String(data.get("questionType") ?? "MULTIPLE_CHOICE"), answerConfig, correctAnswer, order: Number(data.get("order")) });
              }, "Question added.", async () => { const items = await api.listExerciseQuestions(exercise.id); setQuestions(items); setQuestionCount(items.length); })}>
                <Field label="Prompt"><textarea name="question" required rows={2} /></Field>
                <Field label="Type"><select name="questionType">{exerciseTypes.map((item) => <option key={item.code}>{item.code}</option>)}</select></Field>
                <Field label="Answer configuration (JSON)"><textarea name="answerConfig" rows={2} defaultValue={'{"options":["Option A","Option B"]}'} /></Field>
                <Field label="Correct answer (JSON)"><input name="correctAnswer" required defaultValue={'"Option A"'} /></Field>
                <Field label="Position"><input name="order" type="number" min="0" defaultValue={currentQuestionCount} /></Field>
                <button className="button button-quiet button-small" disabled={busy}>Add question</button>
              </form>
            </details>
          </> : null}
          <div className="studio-actions">
            {can(user, "exercise.publish") ? <button className="button button-quiet button-small" disabled={busy || exercise.status === "PUBLISHED"} onClick={() => void perform(() => api.publishStudioExercise(exercise.id), "Exercise published.", () => refreshLessonAssets(lessonId))}>Publish exercise</button> : null}
            {can(user, "exercise.delete") ? <button className="button button-quiet button-small" disabled={busy} onClick={() => { if (window.confirm(`Delete “${exercise.title}”?`)) void perform(() => api.deleteStudioExercise(exercise.id), "Exercise deleted.", () => refreshLessonAssets(lessonId)); }}>Delete exercise</button> : null}
          </div>
        </> : null}
      </section>

      <section className="studio-section"><h3>Course access & collaboration</h3>{course ? <>
        {owner ? <form className="studio-form" onSubmit={(event) => submit(event, (data) => api.setCourseAccess(course.id, { visibility: String(data.get("visibility")), type: String(data.get("type")), ...(String(data.get("type")) === "PREMIUM" ? { planId: String(data.get("planId")) } : {}) }), "Course access updated.", async () => { const result = await api.getCourseAccess(course.id); setAccess({ visibility: result.visibility, type: result.accessRule?.type ?? "FREE", planId: result.accessRule?.planId ?? "" }); })}><Field label="Visibility"><select name="visibility" value={access.visibility} onChange={(event) => setAccess((current) => ({ ...current, visibility: event.target.value }))}><option>PUBLIC</option><option>PRIVATE</option><option>UNLISTED</option></select></Field><Field label="Access type"><select name="type" value={access.type} onChange={(event) => setAccess((current) => ({ ...current, type: event.target.value }))}><option>FREE</option><option>PREMIUM</option><option>INVITE_ONLY</option><option>PRIVATE</option></select></Field>{access.type === "PREMIUM" ? <Field label="Plan ID"><input name="planId" required value={access.planId ?? ""} onChange={(event) => setAccess((current) => ({ ...current, planId: event.target.value }))} /></Field> : null}<button className="button button-quiet button-small" disabled={busy}>Save access</button></form> : null}
        {owner ? <><h4>Members</h4><ul className="studio-list">{members.map((item) => <li key={item.userId}><strong>{item.user?.username || item.userId}</strong><span>{item.role} · {item.user?.email || item.userId}</span>{item.role !== "OWNER" ? <button className="button button-quiet button-small" disabled={busy} onClick={() => void perform(() => api.removeCourseMember(course.id, item.userId), "Member removed.", async () => setMembers(await api.listCourseMembers(course.id)))}>Remove</button> : null}</li>)}</ul><form className="studio-form studio-inline-form" onSubmit={(event) => submit(event, (data) => api.addCourseMember(course.id, String(data.get("userId")), String(data.get("role")) as "EDITOR" | "REVIEWER"), "Member added.", async () => setMembers(await api.listCourseMembers(course.id)))}><Field label="User ID"><input name="userId" required /></Field><Field label="Role"><select name="role"><option>EDITOR</option><option>REVIEWER</option></select></Field><button className="button button-secondary button-small" disabled={busy}>Add member</button></form><form className="studio-form studio-inline-form" onSubmit={(event) => submit(event, (data) => api.transferCourseOwner(course.id, String(data.get("userId"))), "Ownership transferred.", async () => setMembers(await api.listCourseMembers(course.id)))}><Field label="Transfer ownership to member ID"><input name="userId" required /></Field><button className="button button-quiet button-small" disabled={busy}>Transfer owner</button></form></> : null}
        {!isCourseMember ? <form className="studio-form studio-inline-form" onSubmit={(event) => submit(event, (data) => api.createCourseRequest(course.id, String(data.get("role")) as "EDITOR" | "REVIEWER"), "Collaboration request sent.")}><Field label="Request access as"><select name="role"><option>REVIEWER</option><option>EDITOR</option></select></Field><button className="button button-secondary button-small" disabled={busy}>Request collaboration</button></form> : null}
        {owner && visibleRequests.length ? <><h4>Pending requests</h4><ul className="studio-list">{visibleRequests.map((item) => <li key={item.id}><strong>{item.user?.username || item.user?.email || item.id}</strong><span>{item.requestedRole}</span><button className="button button-quiet button-small" disabled={busy} onClick={() => void perform(() => api.decideCourseRequest(item.id, "APPROVED"), "Request approved.", async () => { setRequests(await api.listCourseRequests(course.id)); setMembers(await api.listCourseMembers(course.id)); })}>Approve</button><button className="button button-quiet button-small" disabled={busy} onClick={() => void perform(() => api.decideCourseRequest(item.id, "REJECTED"), "Request declined.", async () => setRequests(await api.listCourseRequests(course.id)))}>Decline</button></li>)}</ul></> : null}
      </> : <p className="admin-empty">Choose a course to manage its access and collaborators.</p>}</section>
    </div>
    </details>
    <div className="studio-bottom-actions"><button className="button button-quiet button-small" disabled={busy} onClick={() => void perform(refreshCourses, "Course list refreshed.")}>Refresh courses</button>{lessonId ? <button className="button button-quiet button-small" disabled={busy} onClick={() => { setRecommendation(""); void api.recommendExerciseType(lessonId).then((value) => { const type = value.recommendedType; setRecommendation(type ? `Recommended: ${typeof type === "string" ? type : type.name ?? type.code}` : "Add an exercise first to get a recommendation."); }).catch((cause) => setError(messageOf(cause))); }}>Recommend exercise type</button> : null}{recommendation ? <span className="studio-recommendation" role="status">{recommendation}</span> : null}</div>
  </section>;
}
