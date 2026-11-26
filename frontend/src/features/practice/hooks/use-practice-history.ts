"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, isAborted } from "../../../shared/api/http";
import { LatestRequest } from "../../../shared/latest-request";
import { getHistory } from "../api";
import type { PracticeEvent } from "../types";

export function usePracticeHistory(wordId: string, refreshVersion = 0) {
  const [events, setEvents] = useState<PracticeEvent[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requests = useRef(new LatestRequest());

  const load = useCallback(async (nextCursor?: string) => {
    const request = requests.current.start();
    try {
      const result = await getHistory(wordId, nextCursor, request.signal);
      if (!request.isCurrent()) return;
      setEvents((previous) => nextCursor
        ? [...new Map([...previous, ...result.events].map((event) => [event.id, event])).values()]
        : result.events);
      setCursor(result.nextCursor);
      setError(null);
    } catch (cause) {
      if (request.isCurrent() && !isAborted(cause)) setError(errorMessage(cause));
    } finally {
      if (request.isCurrent()) setLoading(false);
    }
  }, [wordId]);

  useEffect(() => {
    const scope = requests.current;
    void load();
    return () => scope.cancel();
  }, [load, refreshVersion]);

  return {
    events,
    cursor,
    loading,
    error,
    reload: () => {
      setLoading(true);
      void load();
    },
    more: () => {
      if (cursor && !loading) {
        setLoading(true);
        void load(cursor);
      }
    },
  };
}
