"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, errorMessage, isAborted } from "../../../shared/api/http";
import type { UpcomingScheduleItem } from "../../review-scheduler/types";
import { recordRecall } from "../api";
import { practiceStatusForWord } from "../practice-status";
import { createRecallAttempt, RecallAttempt } from "../recall-attempt";
import type { RecallConfidence } from "../types";

type PracticeStatus = {
  busy: boolean;
  saved: boolean;
  pending: boolean;
  error: string | null;
  errorKind: "auth" | "forbidden" | "inaccessible" | "other" | null;
  refreshError: boolean;
  appointment: UpcomingScheduleItem | null;
  response: string;
  confidence?: RecallConfidence;
  assessment: boolean | null;
};

type RefreshAfterRecall = (wordId: string) => Promise<UpcomingScheduleItem | null>;
type OnRecallSaved = (wordId: string) => void;

const EMPTY_STATUS: PracticeStatus = {
  busy: false,
  saved: false,
  pending: false,
  error: null,
  errorKind: null,
  refreshError: false,
  appointment: null,
  response: "",
  confidence: undefined,
  assessment: null,
};

function submissionMessage(error: unknown): { message: string; kind: PracticeStatus["errorKind"] } {
  if (error instanceof ApiError) {
    if (error.status === 401) return { message: "Your session expired. Sign in again, then retry this result.", kind: "auth" };
    if (error.status === 403) return { message: "You no longer have permission to practise this word.", kind: "forbidden" };
    if (error.status === 404) return { message: "This word is no longer available in your saved words. Choose another word.", kind: "inaccessible" };
    if (error.status >= 500) return { message: "The server couldn’t save your result. Your answer is kept; retry when it’s available.", kind: "other" };
  }
  if (isAborted(error)) return { message: "Your session ended before this result was confirmed. Sign in again, then retry.", kind: "auth" };
  if (error instanceof TypeError) return { message: "Couldn’t reach the server. Check your connection and retry; your answer is kept.", kind: "other" };
  return { message: errorMessage(error, "Could not save this result. Check your connection and retry."), kind: "other" };
}

// The workspace owns this hook so an in-flight request keeps its exact payload
// if the learner changes views or a card is replaced before the server replies.
export function usePractice(
  wordId: string | null,
  refreshAfterSave: RefreshAfterRecall,
  onRecallSaved?: OnRecallSaved,
) {
  const attempts = useRef(new Map<string, RecallAttempt>());
  const busyIds = useRef(new Set<string>());
  const mounted = useRef(true);
  const [statuses, setStatuses] = useState<Record<string, PracticeStatus>>({});

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function setStatus(id: string, update: (current: PracticeStatus) => PracticeStatus) {
    if (!mounted.current) return;
    setStatuses((previous) => ({
      ...previous,
      [id]: update(previous[id] ?? EMPTY_STATUS),
    }));
  }

  function getAttempt(id: string) {
    let attempt = attempts.current.get(id);
    if (!attempt) {
      attempt = new RecallAttempt();
      attempts.current.set(id, attempt);
    }
    return attempt;
  }

  async function refreshSaved(id: string) {
    if (busyIds.current.has(id) || !attempts.current.get(id)?.saved) return;
    busyIds.current.add(id);
    setStatus(id, (current) => ({ ...current, busy: true, refreshError: false }));
    try {
      const appointment = await refreshAfterSave(id);
      setStatus(id, (current) => ({
        ...current,
        busy: false,
        saved: true,
        error: null,
        refreshError: false,
        appointment,
      }));
    } catch {
      setStatus(id, (current) => ({
        ...current,
        busy: false,
        saved: true,
        refreshError: true,
      }));
    } finally {
      busyIds.current.delete(id);
    }
  }

  async function submitAttempt(
    id: string,
    makePayload: () => ReturnType<typeof createRecallAttempt>,
  ) {
    if (!id || busyIds.current.has(id)) return;
    const attempt = getAttempt(id);
    if (attempt.saved) return;

    busyIds.current.add(id);
    setStatus(id, (current) => ({ ...current, busy: true, pending: true, error: null, errorKind: null, refreshError: false }));
    try {
      const savedNow = await attempt.submit(makePayload, recordRecall);
      if (!savedNow) return;

      onRecallSaved?.(id);
      setStatus(id, (current) => ({ ...current, busy: true, saved: true, error: null, errorKind: null }));
      try {
        const appointment = await refreshAfterSave(id);
        setStatus(id, (current) => ({
          ...current,
          saved: true,
          error: null,
          refreshError: false,
          appointment,
        }));
      } catch {
        // The event is already committed. A refresh retry must never POST it again.
        setStatus(id, (current) => ({ ...current, saved: true, refreshError: true }));
      }
    } catch (error) {
      const failure = submissionMessage(error);
      setStatus(id, (current) => ({
        ...current,
        saved: false,
        error: failure.message,
        errorKind: failure.kind,
        refreshError: false,
      }));
    } finally {
      busyIds.current.delete(id);
      setStatus(id, (current) => ({ ...current, busy: false }));
    }
  }

  const status = practiceStatusForWord(statuses, wordId, EMPTY_STATUS);
  return {
    busy: status.busy,
    saved: status.saved,
    pending: status.pending,
    error: status.error,
    canChooseAnother: wordId
      ? statuses[wordId]?.errorKind === "forbidden" || statuses[wordId]?.errorKind === "inaccessible"
      : false,
    refreshError: status.refreshError,
    appointment: status.appointment,
    response: status.response,
    confidence: status.confidence,
    assessment: status.assessment,
    setResponse(response: string) {
      if (!wordId || busyIds.current.has(wordId) || attempts.current.get(wordId)?.pending) return;
      setStatus(wordId, (current) => ({ ...current, response }));
    },
    setConfidence(confidence?: RecallConfidence) {
      if (!wordId || busyIds.current.has(wordId) || attempts.current.get(wordId)?.pending) return;
      setStatus(wordId, (current) => ({ ...current, confidence }));
    },
    submit(correct: boolean, response: string, confidence?: RecallConfidence) {
      if (!wordId) return Promise.resolve();
      const id = wordId;
      setStatus(id, (current) => ({ ...current, assessment: correct, response, confidence }));
      return submitAttempt(id, () => createRecallAttempt(id, correct, response, confidence));
    },
    retry() {
      if (!wordId) return Promise.resolve();
      const id = wordId;
      const pending = attempts.current.get(id)?.pending;
      if (!pending) return Promise.resolve();
      return submitAttempt(id, () => pending);
    },
    refreshSchedule() {
      if (!wordId) return Promise.resolve();
      return refreshSaved(wordId);
    },
    beginAttempt(id: string) {
      const attempt = attempts.current.get(id);
      if (attempt?.saved && !busyIds.current.has(id)) {
        attempts.current.delete(id);
        setStatus(id, () => EMPTY_STATUS);
      }
    },
    skip(id: string) {
      if (busyIds.current.has(id)) return;
      if (attempts.current.get(id)?.pending && !["forbidden", "inaccessible"].includes(statuses[id]?.errorKind ?? "")) return;
      attempts.current.delete(id);
      setStatus(id, () => EMPTY_STATUS);
    },
  };
}
