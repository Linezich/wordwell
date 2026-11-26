import { apiRequest } from "../../shared/api/http";
import type { Word } from "../vocabulary/types";
import type { WordDetail } from "../vocabulary/api";

export type AdminUser = {
  id: string;
  email: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  status: "ACTIVE" | "SUSPENDED";
  createdAt: string;
  lastLoginAt: string | null;
};

export type UserPage = {
  items: AdminUser[];
  pagination: { limit: number; offset: number; total: number; hasMore: boolean };
};

export type AdminRole = { id: string; name: string; description: string | null };
export type AssignedRole = AdminRole & { assignmentId: string; assignedAt: string };
export type AdminLanguage = { id: string; code: string; name: string };
export type AdminWordPage = {
  items: Word[];
  pagination: { limit: number; offset: number; total: number; hasMore: boolean };
};
export type AdminWordStatusFilter = "active" | "DRAFT" | "SUBMITTED" | "PUBLISHED" | "ARCHIVED" | "all";
export type WordContentInput = {
  text: string;
  languageId: string;
  level?: string | null;
  definitions: Array<{ partOfSpeech: string; meaning: string }>;
  translations?: Array<{ languageId: string; text: string }>;
  examples?: Array<{ sentence: string; translation?: string }>;
};

export function getAdminUsers(search: string, offset: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: "20", offset: String(offset) });
  if (search.trim()) params.set("search", search.trim());
  return apiRequest<UserPage>(`/api/users?${params}`, { signal });
}

export function setAdminUserStatus(userId: string, status: AdminUser["status"]) {
  return apiRequest(`/api/users/${encodeURIComponent(userId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export const getAdminRoles = (signal?: AbortSignal) => apiRequest<{ roles: AdminRole[] }>("/api/roles", { signal });
export const getUserRoles = (userId: string, signal?: AbortSignal) =>
  apiRequest<{ roles: AssignedRole[] }>(`/api/users/${encodeURIComponent(userId)}/roles`, { signal });
export const assignUserRole = (userId: string, roleId: string) =>
  apiRequest(`/api/users/${encodeURIComponent(userId)}/roles`, {
    method: "POST",
    body: JSON.stringify({ roleId }),
  });
export const removeUserRole = (userId: string, roleId: string) =>
  apiRequest(`/api/users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleId)}`, {
    method: "DELETE",
  });

export function getAdminWords(search: string, offset: number, signal?: AbortSignal, status: AdminWordStatusFilter = "active") {
  const params = new URLSearchParams({ limit: "20", offset: String(offset) });
  if (search.trim()) params.set("search", search.trim());
  if (status === "all") params.set("includeArchived", "true");
  else if (status !== "active") params.set("status", status);
  return apiRequest<AdminWordPage>(`/api/vocabulary/admin/words?${params}`, { signal, cache: "no-store" });
}
export const getAdminWord = (wordId: string) =>
  apiRequest<WordDetail>(`/api/vocabulary/words/${encodeURIComponent(wordId)}`, { cache: "no-store" });
export const getAdminLanguages = (signal?: AbortSignal) =>
  apiRequest<AdminLanguage[]>("/api/vocabulary/languages", { signal });
export const createAdminWord = (input: WordContentInput) =>
  apiRequest<Word>("/api/vocabulary/words", { method: "POST", body: JSON.stringify({ ...input, level: input.level ?? undefined }) });
export const updateAdminWord = (wordId: string, input: WordContentInput) =>
  apiRequest<WordDetail>(`/api/vocabulary/words/${encodeURIComponent(wordId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
export const publishAdminWord = (wordId: string) =>
  apiRequest<WordDetail>(`/api/vocabulary/words/${encodeURIComponent(wordId)}/publish`, { method: "PATCH" });
export const archiveAdminWord = (wordId: string) =>
  apiRequest<{ success: true; id: string; status: "ARCHIVED" }>(`/api/vocabulary/words/${encodeURIComponent(wordId)}`, { method: "DELETE" });
export type ArchiveAllWordsResult = { success: true; archivedCount: number };

export const archiveAllWords = () =>
  apiRequest<ArchiveAllWordsResult>("/api/vocabulary/admin/words", {
    method: "DELETE",
    body: JSON.stringify({ confirm: "DELETE_ALL_WORDS" }),
  });
