import { apiRequest } from "../../shared/api/http";
import type { Word } from "../vocabulary/types";

export type KnowledgeMap = {
  summary: {
    catalog: number;
    saved: number;
    practised: number;
    notAssessed: number;
    selfReportedKnown: { available: boolean; count: number | null };
    wantsToLearn: { available: boolean; count: number | null };
  };
  groups: Array<{ key: string; label: string; total: number; saved: number; practised: number; notAssessed: number }>;
  pagination: { limit: number; offset: number; total: number; hasMore: boolean };
};

export type KnowledgeMapGroup = {
  group: string;
  items: Array<{
    word: Word;
    relationship: { saved: boolean; practised: boolean; selfReportedKnown: boolean | null; wantsToLearn: boolean | null; assessment: "PRACTISED" | "NOT_ASSESSED" };
  }>;
  pagination: { limit: number; offset: number; total: number; hasMore: boolean };
};

export const knowledgeMapKeys = {
  all: (userId: string) => ["knowledge-map", userId] as const,
  group: (userId: string, group: string) => ["knowledge-map", userId, "group", group] as const,
};

export const getKnowledgeMap = (signal?: AbortSignal) =>
  apiRequest<KnowledgeMap>("/api/vocabulary/knowledge-map", { signal });

export const getKnowledgeMapGroup = (group: string, signal?: AbortSignal) =>
  apiRequest<KnowledgeMapGroup>(`/api/vocabulary/knowledge-map/groups/${encodeURIComponent(group)}`, { signal });
