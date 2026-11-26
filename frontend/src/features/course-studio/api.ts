import { apiRequest } from "../../shared/api/http";

export type StudioCourse = { id: string; title: string; description?: string | null; level?: string | null; status: string; visibility?: string; type?: string; createdById?: string };
export type StudioModule = { id: string; title: string; description?: string | null; order: number; status: string };
export type StudioLesson = { id: string; title: string; description?: string | null; order: number; status: string };
export type StudioExercise = { id: string; title: string; description?: string | null; type: string; exerciseTypeCode?: string; difficulty?: string | null; status: string; order?: number; data?: Record<string, unknown> };
export type StudioMember = { userId: string; role: string; user?: { id: string; username?: string; email?: string; firstName?: string | null; lastName?: string | null } };
export type StudioRequest = { id: string; requestedRole: string; status: string; user?: { id: string; username?: string; email?: string } };
export type ExerciseType = { code: string; name: string; description?: string };

const body = (value: unknown) => ({ method: "POST", body: JSON.stringify(value) });
const patch = (value: unknown) => ({ method: "PATCH", body: JSON.stringify(value) });

export const listStudioCourses = (signal?: AbortSignal) => apiRequest<StudioCourse[]>("/api/courses", { signal, cache: "no-store" });
export const createStudioCourse = (data: { title: string; description?: string; level?: string }) => apiRequest<StudioCourse>("/api/courses", body(data));
export const updateStudioCourse = (id: string, data: Partial<Pick<StudioCourse, "title" | "description" | "level">>) => apiRequest<StudioCourse>(`/api/courses/${encodeURIComponent(id)}`, patch(data));
export const publishStudioCourse = (id: string) => apiRequest<StudioCourse>(`/api/courses/${encodeURIComponent(id)}/publish`, body({}));
export const getCourseAccess = (id: string, signal?: AbortSignal) => apiRequest<{ visibility: string; accessRule: { type: string; planId?: string | null } | null }>(`/api/courses/${encodeURIComponent(id)}/access`, { signal, cache: "no-store" });
export const setCourseAccess = (id: string, data: { visibility: string; type: string; planId?: string }) => apiRequest(`/api/courses/${encodeURIComponent(id)}/access`, patch(data));
export const listCourseModules = (courseId: string, signal?: AbortSignal) => apiRequest<StudioModule[]>(`/api/courses/${encodeURIComponent(courseId)}/modules`, { signal, cache: "no-store" });
export const createCourseModule = (courseId: string, data: { title: string; description?: string; order: number }) => apiRequest<StudioModule>(`/api/courses/${encodeURIComponent(courseId)}/modules`, body(data));
export const updateCourseModule = (id: string, data: Partial<Pick<StudioModule, "title" | "description" | "order">>) => apiRequest<StudioModule>(`/api/course-modules/${encodeURIComponent(id)}`, patch(data));
export const publishCourseModule = (id: string) => apiRequest<StudioModule>(`/api/course-modules/${encodeURIComponent(id)}/publish`, body({}));
export const deleteCourseModule = (id: string) => apiRequest(`/api/course-modules/${encodeURIComponent(id)}`, { method: "DELETE" });
export const listStudioLessons = (moduleId: string, signal?: AbortSignal) => apiRequest<StudioLesson[]>(`/api/course-modules/${encodeURIComponent(moduleId)}/lessons`, { signal, cache: "no-store" });
export const createStudioLesson = (moduleId: string, data: { title: string; description?: string; order: number }) => apiRequest<StudioLesson>(`/api/course-modules/${encodeURIComponent(moduleId)}/lessons`, body(data));
export const updateStudioLesson = (id: string, data: Partial<Pick<StudioLesson, "title" | "description" | "order">>) => apiRequest<StudioLesson>(`/api/lessons/${encodeURIComponent(id)}`, patch(data));
export const publishStudioLesson = (id: string) => apiRequest<StudioLesson>(`/api/lessons/${encodeURIComponent(id)}/publish`, body({}));
export const deleteStudioLesson = (id: string) => apiRequest(`/api/lessons/${encodeURIComponent(id)}`, { method: "DELETE" });
export const createLessonBlock = (lessonId: string, data: { type: string; content: string; order: number }) => apiRequest(`/api/lessons/${encodeURIComponent(lessonId)}/blocks`, body(data));
export const listLessonBlocks = (lessonId: string, signal?: AbortSignal) => apiRequest<Array<{ id: string; type: string; content: string; order: number }>>(`/api/lessons/${encodeURIComponent(lessonId)}/blocks`, { signal, cache: "no-store" });
export const attachLessonWord = (lessonId: string, data: { wordId: string; order: number }) => apiRequest(`/api/lessons/${encodeURIComponent(lessonId)}/vocabulary`, body(data));
export const createStudioExercise = (lessonId: string, data: { title?: string; description?: string | null; type: string; exerciseTypeCode?: string; difficulty?: string; order?: number; data?: Record<string, unknown> }) => apiRequest<StudioExercise>(`/api/lessons/${encodeURIComponent(lessonId)}/exercises`, body(data));
export const updateStudioExercise = (id: string, data: Record<string, unknown>) => apiRequest<StudioExercise>(`/api/exercises/${encodeURIComponent(id)}`, patch(data));
export const publishStudioExercise = (id: string) => apiRequest<StudioExercise>(`/api/exercises/${encodeURIComponent(id)}/publish`, body({}));
export const deleteStudioExercise = (id: string) => apiRequest(`/api/exercises/${encodeURIComponent(id)}`, { method: "DELETE" });
export const listLessonExercises = async (lessonId: string, signal?: AbortSignal) => (await apiRequest<StudioExercise[]>(`/api/lessons/${encodeURIComponent(lessonId)}/exercises`, { signal, cache: "no-store" })).filter((exercise) => !exercise.data?.simpleLessonQuiz);
export const listExerciseTypes = (signal?: AbortSignal) => apiRequest<ExerciseType[]>("/api/exercise-types", { signal, cache: "no-store" });
export const listExerciseQuestions = (exerciseId: string, signal?: AbortSignal) => apiRequest<Array<{ id: string; question: string; questionType: string; order: number; answerConfig: unknown; correctAnswer: unknown }>>(`/api/exercises/${encodeURIComponent(exerciseId)}/questions`, { signal, cache: "no-store" });
export const addExerciseQuestion = (exerciseId: string, data: { question: string; questionType: string; answerConfig: Record<string, unknown>; correctAnswer: unknown; order: number }) => apiRequest(`/api/exercises/${encodeURIComponent(exerciseId)}/questions`, body(data));
export const attachExercise = (lessonId: string, exerciseId: string, order: number) => apiRequest(`/api/lessons/${encodeURIComponent(lessonId)}/exercises/${encodeURIComponent(exerciseId)}/attach`, body({ order }));
export const listCourseMembers = (courseId: string, signal?: AbortSignal) => apiRequest<StudioMember[]>(`/api/courses/${encodeURIComponent(courseId)}/members`, { signal, cache: "no-store" });
export const addCourseMember = (courseId: string, userId: string, role: "EDITOR" | "REVIEWER") => apiRequest(`/api/courses/${encodeURIComponent(courseId)}/members`, body({ userId, role }));
export const removeCourseMember = (courseId: string, userId: string) => apiRequest(`/api/courses/${encodeURIComponent(courseId)}/members/${encodeURIComponent(userId)}`, { method: "DELETE" });
export const transferCourseOwner = (courseId: string, userId: string) => apiRequest(`/api/courses/${encodeURIComponent(courseId)}/owner`, patch({ userId }));
export const listCourseRequests = (courseId: string, signal?: AbortSignal) => apiRequest<StudioRequest[]>(`/api/courses/${encodeURIComponent(courseId)}/requests`, { signal, cache: "no-store" });
export const createCourseRequest = (courseId: string, requestedRole: "EDITOR" | "REVIEWER") => apiRequest(`/api/courses/${encodeURIComponent(courseId)}/requests`, body({ requestedRole }));
export const decideCourseRequest = (id: string, status: "APPROVED" | "REJECTED") => apiRequest(`/api/course-requests/${encodeURIComponent(id)}`, patch({ status }));
export const recommendExerciseType = (lessonId: string, signal?: AbortSignal) => apiRequest<{ strategy: string; recommendedType: { id: string; code: string; name: string } | null }>(`/api/lessons/${encodeURIComponent(lessonId)}/recommended-exercise-type`, { signal, cache: "no-store" });

export type SimpleLessonQuestion = { prompt: string; options: string[]; correctIndex: number };
export type SimpleLessonDocument = { text: string; imageUrl: string; imageAlt: string; rules: string[]; questions: SimpleLessonQuestion[]; revision: string; status: string; extraBlocks: number };
export const getSimpleLesson = (lessonId: string, signal?: AbortSignal) => apiRequest<SimpleLessonDocument>(`/api/lessons/${encodeURIComponent(lessonId)}/content`, { signal, cache: "no-store" });
export const saveSimpleLesson = (lessonId: string, data: Pick<SimpleLessonDocument, "text" | "imageUrl" | "imageAlt" | "rules" | "questions"> & { baseRevision: string; publish: boolean }) => apiRequest<SimpleLessonDocument>(`/api/lessons/${encodeURIComponent(lessonId)}/content`, { method: "PUT", body: JSON.stringify(data) });

export const moveStudioChapter = (id: string, direction: "up" | "down", expectedNeighborId: string) => apiRequest<StudioModule[]>(`/api/course-modules/${encodeURIComponent(id)}/move`, body({ direction, expectedNeighborId }));
export const moveStudioLesson = (id: string, direction: "up" | "down", expectedNeighborId: string) => apiRequest<StudioLesson[]>(`/api/lessons/${encodeURIComponent(id)}/move`, body({ direction, expectedNeighborId }));
