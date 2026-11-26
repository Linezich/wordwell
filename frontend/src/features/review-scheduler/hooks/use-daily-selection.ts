"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, isAborted } from "../../../shared/api/http";
import { getDailySelection, createDailySelection, type DailySelection } from "../api";

export function useDailySelection(enabled = true) {
  const [selection, setSelection] = useState<DailySelection["selection"]>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(false);

  const load = useCallback(async (readOnly = false): Promise<DailySelection | null> => {
    const id = ++requestId.current;
    controller.current?.abort();
    const currentController = new AbortController();
    controller.current = currentController;
    setLoading(true);
    setError(null);
    try {
      const result = await (readOnly ? getDailySelection(currentController.signal) : createDailySelection(currentController.signal));
      if (mounted.current && id === requestId.current) setSelection(result.selection);
      return result;
    } catch (cause) {
      if (mounted.current && id === requestId.current && !isAborted(cause)) setError(errorMessage(cause));
      return null;
    } finally {
      if (mounted.current && id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    if (enabled) {
      const initialLoad = window.setTimeout(() => {
        if (mounted.current) void load();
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
  }, [enabled, load]);

  useEffect(() => {
    if (!enabled) return;
    const refreshForLearningStatus = () => { void load(true); };
    window.addEventListener("vocabulary:learning-status-change", refreshForLearningStatus);
    return () => window.removeEventListener("vocabulary:learning-status-change", refreshForLearningStatus);
  }, [enabled, load]);

  const refresh = useCallback(() => load(true), [load]);

  return { refresh, selection, loading: enabled && loading, error, reload: load };
}
