import { apiRequest } from "../../shared/api/http";
import type { CatalogPage, Word } from "./types";
export function getCatalog(
  search = "",
  offset = 0,
  signal?: AbortSignal,
  limit = 20,
  categoryId?: string,
) {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (search.trim()) query.set("search", search.trim());
  if (categoryId) query.set("categoryId", categoryId);
  return apiRequest<CatalogPage>(`/api/vocabulary/words?${query}`, { signal, cache: "no-store" });
}
export type WordDetail = Word & {
  definitions: Array<{ id: string; partOfSpeech: string; meaning: string }>;
  translations?: Array<{ id?: string; languageId: string; text: string }>;
  examples?: Array<{ id?: string; sentence: string; translation?: string | null }>;
  pronunciation?: { us: string; uk: string };
  imageUrl?: string;
  imageAlt?: string;
};
export const getWordDetail = (wordId: string, signal?: AbortSignal) =>
  apiRequest<WordDetail>(`/api/vocabulary/words/${encodeURIComponent(wordId)}`, { signal, cache: "no-store" });
