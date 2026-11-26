"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, isAborted } from "../../../shared/api/http";
import { getUpcomingSchedule } from "../api";
import type { UpcomingSchedule } from "../types";

const PAGE_SIZE = 25;

export function useUpcomingSchedule(enabled = true) {
  const [schedule, setSchedule] = useState<UpcomingSchedule | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(false);

  const reload = useCallback(async (
    options: { limit?: number } = {},
  ): Promise<UpcomingSchedule | null> => {
    const id = ++requestId.current;
    controller.current?.abort();
    const currentController = new AbortController();
    controller.current = currentController;
    if (mounted.current) {
      setLoading(true);
      setError(null);
    }
    try {
      const result = await getUpcomingSchedule(
        { limit: options.limit ?? PAGE_SIZE, offset: 0 },
        currentController.signal,
      );
      if (mounted.current && id === requestId.current) setSchedule(result);
      return result;
    } catch (cause) {
      if (mounted.current && id === requestId.current && !isAborted(cause))
        setError(errorMessage(cause));
      return null;
    } finally {
      if (mounted.current && id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    if (enabled) {
      const initialLoad = window.setTimeout(() => {
        if (mounted.current) void reload();
      }, 0);
      return () => {
        mounted.current = false;
        window.clearTimeout(initialLoad);
        requestId.current += 1;
        controller.current?.abort();
      };
    }
    return () => {
      mounted.current = false;
      requestId.current += 1;
      controller.current?.abort();
    };
  }, [enabled, reload]);

  useEffect(() => {
    if (!enabled) return;
    const refreshForLearningStatus = () => { void reload(); };
    window.addEventListener("vocabulary:learning-status-change", refreshForLearningStatus);
    return () => window.removeEventListener("vocabulary:learning-status-change", refreshForLearningStatus);
  }, [enabled, reload]);

  const loadMore = useCallback(async () => {
    const offset = schedule?.nextOffset;
    if (offset === null || offset === undefined || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await getUpcomingSchedule({ limit: PAGE_SIZE, offset });
      setSchedule((current) => current ? {
        ...current,
        items: [...current.items, ...result.items],
        hasMore: result.hasMore,
        nextOffset: result.nextOffset,
      } : current);
    } catch (cause) {
      if (!isAborted(cause)) setError(errorMessage(cause));
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, schedule]);

  return { schedule, loading: enabled && loading, loadingMore, error, reload, loadMore };
}
