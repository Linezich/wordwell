"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, isAborted } from "../../../shared/api/http";
import { getReviewQueue, setReviewTimeZone } from "../api";
import type { ReviewQueue, ReviewQueueGroup } from "../types";

const PAGE_SIZE = 25;

export function useReviewQueue(enabled = true) {
  const [queue, setQueue] = useState<ReviewQueue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState<ReviewQueueGroup | null>(null);
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(false);

  const load = useCallback(async (saveTimeZone = false): Promise<ReviewQueue | null> => {
    const id = ++requestId.current;
    controller.current?.abort();
    const currentController = new AbortController();
    controller.current = currentController;
    setLoading(true);
    setError(null);
    try {
      if (saveTimeZone) {
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        await setReviewTimeZone(timeZone, currentController.signal);
      }
      const result = await getReviewQueue({ limit: PAGE_SIZE }, currentController.signal);
      if (mounted.current && id === requestId.current) setQueue(result);
      return result;
    } catch (cause) {
      if (mounted.current && id === requestId.current && !isAborted(cause)) {
        setError(errorMessage(cause));
      }
      return null;
    } finally {
      if (mounted.current && id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    if (!enabled) {
      return () => {

        mounted.current = false;
        requestId.current += 1;
        controller.current?.abort();
      };
    }
    const initialLoad = window.setTimeout(() => {
      if (mounted.current) void load();
    }, 0);
    return () => {
      mounted.current = false;
      window.clearTimeout(initialLoad);
      requestId.current += 1;
      controller.current?.abort();
    };
  }, [enabled, load]);

  useEffect(() => {
    if (!enabled) return;
    const refreshForLearningStatus = () => { void load(); };
    window.addEventListener("vocabulary:learning-status-change", refreshForLearningStatus);
    return () => window.removeEventListener("vocabulary:learning-status-change", refreshForLearningStatus);
  }, [enabled, load]);

  const loadMore = useCallback(async (group: ReviewQueueGroup) => {
    const offset = queue?.[group].nextOffset;
    if (offset === null || offset === undefined || loadingMore) return null;
    setLoadingMore(group);
    setError(null);
    try {
      const query = group === "newWords"
        ? { limit: PAGE_SIZE, newOffset: offset }
        : group === "scheduled"
          ? { limit: PAGE_SIZE, scheduledOffset: offset }
          : { limit: PAGE_SIZE, recoveryOffset: offset };
      const result = await getReviewQueue(query);
      setQueue((current) => current ? {
        ...current,
        [group]: {
          ...current[group],
          items: [...current[group].items, ...result[group].items],
          hasMore: result[group].hasMore,
          nextOffset: result[group].nextOffset,
        },
      } : current);
      return result[group];
    } catch (cause) {
      if (!isAborted(cause)) setError(errorMessage(cause));
      return null;
    } finally {
      setLoadingMore(null);
    }
  }, [loadingMore, queue]);

  const reload = useCallback(() => load(false), [load]);

  return {
    queue,
    loading: enabled && loading,
    loadingMore,
    error: enabled ? error : null,
    reload,
    loadMore,
  };
}
