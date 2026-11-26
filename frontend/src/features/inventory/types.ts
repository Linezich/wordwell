import type { Word } from "../vocabulary/types";

export type InventoryEntry = {
  id: string;
  createdAt: string;
  wantsToLearn?: boolean | null;
  selfReportedKnown?: boolean | null;
  word: Word;
};
export type InventoryPage = {
  items: InventoryEntry[];
  pagination: { limit: number; offset: number; total: number; hasMore: boolean };
};
