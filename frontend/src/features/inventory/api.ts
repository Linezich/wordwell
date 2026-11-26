import { apiRequest } from "../../shared/api/http";
import type { InventoryPage } from "./types";

export const inventoryKeys = {
  all: (userId: string) => ["inventory", userId] as const,
  page: (userId: string, search: string, offset: number) =>
    ["inventory", userId, "page", search, offset] as const,
};

export function getInventory(search: string, offset: number, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: "12", offset: String(offset) });
  if (search.trim()) query.set("search", search.trim());
  return apiRequest<InventoryPage>(`/api/vocabulary/inventory?${query}`, { signal, cache: "no-store" });
}

export const saveWord = (wordId: string) =>
  apiRequest("/api/vocabulary/inventory", { method: "POST", body: JSON.stringify({ wordId }) });

export const removeWord = (wordId: string) =>
  apiRequest(`/api/vocabulary/inventory/${encodeURIComponent(wordId)}`, { method: "DELETE" });

export const getSavedWordDetail = (wordId: string, signal?: AbortSignal) =>
  apiRequest<{ word: import("../vocabulary/types").Word; savedAt: string }>(`/api/vocabulary/inventory/${encodeURIComponent(wordId)}`, { signal, cache: "no-store" });
