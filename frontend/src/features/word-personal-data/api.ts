import { apiRequest } from "../../shared/api/http";

export type WordPreferences = {
  wordId: string;
  importance: number | null;
  usefulness: number | null;
  wantsToLearn: boolean | null;
};

export type WordNotes = { wordId: string; notes: string | null; mnemonic: string | null };

export const wordPersonalDataKeys = {
  all: (userId: string, wordId: string) => ["word-personal-data", userId, wordId] as const,
};

export const getWordPreferences = (wordId: string, signal?: AbortSignal) =>
  apiRequest<WordPreferences>(`/api/users/me/words/${encodeURIComponent(wordId)}/preferences`, { signal });

export const updateWordPreferences = (wordId: string, input: Omit<WordPreferences, "wordId" | "wantsToLearn">) =>
  apiRequest<WordPreferences>(`/api/users/me/words/${encodeURIComponent(wordId)}/preferences`, {
    method: "PUT",
    body: JSON.stringify(input),
  });

export type WordLearningStatus = "NOT_REVIEWED" | "ALREADY_KNOW" | "LEARNING";
export const updateWordLearningStatus = (wordId: string, status: WordLearningStatus) =>
  apiRequest<{ wordId: string; status: WordLearningStatus }>(`/api/users/me/words/${encodeURIComponent(wordId)}/learning-status`, {
    method: "PUT",
    body: JSON.stringify({ status }),
  });

export const getWordNotes = (wordId: string, signal?: AbortSignal) =>
  apiRequest<WordNotes>(`/api/users/me/words/${encodeURIComponent(wordId)}/notes`, { signal });

export const updateWordNotes = (wordId: string, input: Omit<WordNotes, "wordId">) =>
  apiRequest<WordNotes>(`/api/users/me/words/${encodeURIComponent(wordId)}/notes`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
