import { apiRequest } from "../../shared/api/http";
import { getWordDetail, type WordDetail } from "../vocabulary/api";

export type Course = { id: string; title: string; description: string | null; level: string | null; status: string; visibility?: string };
export type CourseModule = { id: string; courseId: string; title: string; description: string | null; order: number; status: string };
export type Lesson = { id: string; moduleId: string; title: string; description: string | null; order: number; status: string };
export type LessonBlock = { id: string; lessonId: string; type: string; content: string; order: number };
export type LessonVocabulary = { id: string; lessonId: string; wordId: string; order: number };
export type LessonExercise = { id: string; title: string; description: string | null; type: string; difficulty: string | null; status: string; lessonOrder?: number };
export type LessonQuestion = { id: string; exerciseId: string; question: string; questionType: string; answerConfig: unknown; order: number };
export type ExerciseQuestion = { id: string; exerciseId: string; prompt: string; metadata: Record<string, unknown>; order: number };
export type StartedExerciseAttempt = { id: string; status: string; totalQuestions: number; questions: ExerciseQuestion[] };
export type SubmittedExerciseAttempt = { id: string; status: string; score: number; correctAnswers: number; totalQuestions: number; answers: Array<{ questionId: string; isCorrect: boolean; answer: unknown }> };
export type LessonProgress = { id: string; userId: string; lessonId: string; progress: number; completed: boolean; completedAt: string | null };
export type CourseEnrollment = { id: string; courseId: string; course: Course; status: string };
export type ExerciseAttemptSummary = { id: string; exerciseId: string; lessonId: string; status: string; score: number | null; correctAnswers?: number | null; totalQuestions?: number; createdAt: string; completedAt?: string | null };

export const lessonKeys = {
  courses: (userId: string) => ["lessons", userId, "courses"] as const,
  modules: (userId: string, courseId: string) => ["lessons", userId, "modules", courseId] as const,
  lessons: (userId: string, moduleId: string) => ["lessons", userId, "items", moduleId] as const,
  detail: (userId: string, lessonId: string) => ["lessons", userId, "detail", lessonId] as const,
  blocks: (userId: string, lessonId: string) => ["lessons", userId, "blocks", lessonId] as const,
  exercises: (userId: string, lessonId: string) => ["lessons", userId, "exercises", lessonId] as const,
  vocabulary: (userId: string, lessonId: string) => ["lessons", userId, "vocabulary", lessonId] as const,
  questions: (userId: string, lessonId: string, exerciseId: string) => ["lessons", userId, "questions", lessonId, exerciseId] as const,
  progress: (userId: string, lessonId: string) => ["lessons", userId, "progress", lessonId] as const,
  myProgress: (userId: string) => ["lessons", userId, "progress"] as const,
  enrollments: (userId: string) => ["lessons", userId, "enrollments"] as const,
  attempts: (userId: string) => ["lessons", userId, "exercise-attempts"] as const,
};

export const getCourses = (signal?: AbortSignal) => apiRequest<Course[]>("/api/courses", { signal, cache: "no-store" });
export const getCourseModules = (courseId: string, signal?: AbortSignal) => apiRequest<CourseModule[]>(`/api/courses/${encodeURIComponent(courseId)}/modules`, { signal, cache: "no-store" });
export const getLessons = (moduleId: string, signal?: AbortSignal) => apiRequest<Lesson[]>(`/api/course-modules/${encodeURIComponent(moduleId)}/lessons`, { signal, cache: "no-store" });
export const getLessonBlocks = (lessonId: string, signal?: AbortSignal) => apiRequest<LessonBlock[]>(`/api/lessons/${encodeURIComponent(lessonId)}/blocks`, { signal, cache: "no-store" });
export const getLessonExercises = (lessonId: string, signal?: AbortSignal) => apiRequest<LessonExercise[]>(`/api/lessons/${encodeURIComponent(lessonId)}/exercises`, { signal, cache: "no-store" });
export const getLessonVocabulary = (lessonId: string, signal?: AbortSignal) => apiRequest<LessonVocabulary[]>(`/api/lessons/${encodeURIComponent(lessonId)}/vocabulary`, { signal, cache: "no-store" });
export const getLessonQuestionPreviews = async (lessonId: string, exerciseId: string, signal?: AbortSignal) => apiRequest<LessonQuestion[]>(`/api/lessons/${encodeURIComponent(lessonId)}/exercises/${encodeURIComponent(exerciseId)}/questions`, { signal, cache: "no-store" });
export async function getLessonWordDetails(lessonId: string, signal?: AbortSignal): Promise<WordDetail[]> {
  const links = await getLessonVocabulary(lessonId, signal);
  return Promise.all(links.map(({ wordId }) => getWordDetail(wordId, signal)));
}
export const getLessonProgress = (lessonId: string, signal?: AbortSignal) => apiRequest<LessonProgress | null>(`/api/lessons/${encodeURIComponent(lessonId)}/progress`, { signal, cache: "no-store" });
export const getMyLessonProgress = (signal?: AbortSignal) => apiRequest<LessonProgress[]>("/api/users/me/lesson-progress", { signal, cache: "no-store" });
export const saveLessonProgress = (lessonId: string, progress: number) => apiRequest<LessonProgress>(`/api/lessons/${encodeURIComponent(lessonId)}/progress`, { method: "PUT", body: JSON.stringify({ progress }) });
export const getMyCourses = (signal?: AbortSignal) => apiRequest<CourseEnrollment[]>("/api/users/me/courses", { signal, cache: "no-store" });
export const enrollInCourse = (courseId: string) => apiRequest(`/api/courses/${encodeURIComponent(courseId)}/enroll`, { method: "POST" });
export const startExerciseAttempt = (lessonId: string, exerciseId: string) => apiRequest<StartedExerciseAttempt>(`/api/lessons/${encodeURIComponent(lessonId)}/exercises/${encodeURIComponent(exerciseId)}/attempts`, { method: "POST" });
export const submitExerciseAttempt = (attemptId: string, answers: Array<{ questionId: string; answer: unknown }>) => apiRequest<SubmittedExerciseAttempt>(`/api/exercise-attempts/${encodeURIComponent(attemptId)}/submit`, { method: "POST", body: JSON.stringify({ answers }) });
export const getMyExerciseAttempts = (signal?: AbortSignal) => apiRequest<ExerciseAttemptSummary[]>("/api/exercise-attempts/me", { signal, cache: "no-store" });
