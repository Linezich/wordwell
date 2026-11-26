"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "../../../shared/api/http";
import { getInventory, inventoryKeys, removeWord } from "../api";
import type { InventoryPage } from "../types";

const empty: InventoryPage = {
  items: [],
  pagination: { limit: 12, offset: 0, total: 0, hasMore: false },
};

export function useInventory(userId: string, enabled = true) {
  const [query, setQuery] = useState({ search: "", offset: 0 });
  const queryClient = useQueryClient();
  const inventoryQuery = useQuery({
    queryKey: inventoryKeys.page(userId, query.search, query.offset),
    queryFn: ({ signal }) => getInventory(query.search, query.offset, signal),
    enabled: Boolean(userId) && enabled,
    placeholderData: (previous) => previous,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: 30_000,
  });
  const data = inventoryQuery.data ?? empty;
  const pageKey = inventoryKeys.page(userId, query.search, query.offset);
  const removeMutation = useMutation({
    mutationFn: removeWord,
    onSuccess: async (_result, wordId) => {
      const current = queryClient.getQueryData<InventoryPage>(pageKey);
      if (current) {
        const items = current.items.filter((entry) => entry.word.id !== wordId);
        const total = Math.max(0, current.pagination.total - Number(items.length !== current.items.length));
        if (items.length === 0 && query.offset > 0) {
          setQuery((previous) => ({
            ...previous,
            offset: Math.max(0, query.offset - current.pagination.limit),
          }));
        } else {
          queryClient.setQueryData<InventoryPage>(pageKey, {
            ...current,
            items,
            pagination: {
              ...current.pagination,
              total,
              hasMore: query.offset + items.length < total,
            },
          });
        }
      }
      await queryClient.invalidateQueries({ queryKey: inventoryKeys.all(userId) });
    },
  });

  const reload = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: inventoryKeys.all(userId) });
  }, [queryClient, userId]);

  function search(value: string) {
    setQuery({ search: value, offset: 0 });
  }

  function goTo(offset: number) {
    setQuery((current) => ({ ...current, offset: Math.max(0, offset) }));
  }

  return {
    data,
    loading: enabled && inventoryQuery.isPending,
    error: enabled && inventoryQuery.error ? errorMessage(inventoryQuery.error) : null,
    removingId: removeMutation.isPending ? removeMutation.variables ?? null : null,
    removeError: removeMutation.error ? errorMessage(removeMutation.error) : null,
    remove: removeMutation.mutateAsync,
    query,
    search,
    goTo,
    reload,
  };
}
