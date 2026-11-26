import { apiRequest } from "../../../shared/api/http";
import type { AuthoringDocument, VocabularyContent, QuestionType } from "./types";
import type { WordDetail } from "../api";
export const getAuthoringDocument = (wordId: string, signal?: AbortSignal) =>
  apiRequest<AuthoringDocument>(`/api/vocabulary/words/${encodeURIComponent(wordId)}/authoring`, { signal, cache: "no-store" });
export const saveAuthoringDocument = (wordId: string | null, baseRevisionId: string | null, content: VocabularyContent) =>
  apiRequest<AuthoringDocument>(wordId ? `/api/vocabulary/words/${encodeURIComponent(wordId)}/authoring` : "/api/vocabulary/authoring", {
    method: wordId ? "PUT" : "POST", body: JSON.stringify({ baseRevisionId, content }),
  });
export type VocabularyVisibility = "PUBLIC" | "PRIVATE";
export type VocabularyCategory = { id: string; name: string; description: string | null };
export const getVocabularyCategories = (signal?: AbortSignal) =>
  apiRequest<{ items: VocabularyCategory[] }>("/api/vocabulary/categories", { signal, cache: "no-store" });
export const createVocabularyCategory = (name: string, description: string) =>
  apiRequest<VocabularyCategory>("/api/vocabulary/categories", { method: "POST", body: JSON.stringify({ name, description }) });
export const renameVocabularyCategory = (categoryId: string, name: string, description: string) =>
  apiRequest<VocabularyCategory>(`/api/vocabulary/categories/${encodeURIComponent(categoryId)}`, { method: "PATCH", body: JSON.stringify({ name, description }) });
export const deleteVocabularyCategory = (categoryId: string) =>
  apiRequest<{ success: true; id: string }>(`/api/vocabulary/categories/${encodeURIComponent(categoryId)}`, { method: "DELETE" });
export const createPersonalVocabularyCard = (content: VocabularyContent, visibility: VocabularyVisibility = "PUBLIC") =>
  apiRequest<AuthoringDocument>("/api/vocabulary/personal/authoring", {
    method: "POST", body: JSON.stringify({ content, visibility }),
  });
export const savePersonalVocabularyCard = (wordId: string, baseRevisionId: string | null, content: VocabularyContent) =>
  apiRequest<AuthoringDocument>(`/api/vocabulary/personal/${encodeURIComponent(wordId)}/authoring`, {
    method: "PUT", body: JSON.stringify({ baseRevisionId, content }),
  });
export const deletePersonalVocabularyCard = (wordId: string) =>
  apiRequest<{ success: true; id: string; status: "ARCHIVED" }>(`/api/vocabulary/personal/${encodeURIComponent(wordId)}`, { method: "DELETE" });
export const getPersonalVocabularyCards = (signal?: AbortSignal) =>
  apiRequest<{ items: WordDetail[] }>("/api/vocabulary/personal", { signal, cache: "no-store" });
export const requestPersonalVocabularyPublication = (wordId: string) =>
  apiRequest<{ success: true; id: string; status: "SUBMITTED" | "PUBLISHED" }>(`/api/vocabulary/personal/${encodeURIComponent(wordId)}/request-publication`, { method: "POST" });
export const publishAuthoringDocument = (wordId: string, revisionId: string) =>
  apiRequest<AuthoringDocument>(`/api/vocabulary/words/${encodeURIComponent(wordId)}/authoring/publish`, { method: "POST", body: JSON.stringify({ revisionId }) });
export type LearnerQuestion = { id: string; type: QuestionType; prompt: string; hint: string; options: Array<{ id: string; text: string }> };
export type LearnerQuestions = { revisionId: string | null; questions: LearnerQuestion[] };
export const getAuthoredQuestions = (wordId: string, signal?: AbortSignal) =>
  apiRequest<LearnerQuestions>(`/api/vocabulary/words/${encodeURIComponent(wordId)}/practice-questions`, { signal, cache: "no-store" });
export type CheckedAnswer = { questionId: string; correct: boolean | null; correctOptionId: string | null; meaning: string; explanation: string };
export const checkAuthoredAnswer = (wordId: string, revisionId: string, questionId: string, answer: { optionId?: string; selfAssessment?: boolean; idempotencyKey?: string }) =>
  apiRequest<CheckedAnswer>(`/api/vocabulary/words/${encodeURIComponent(wordId)}/practice-questions/check`, { method: "POST", body: JSON.stringify({ revisionId, questionId, ...answer }) });
