"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Word } from "../../vocabulary/types";
import type { UpcomingScheduleItem } from "../types";
import { useUpcomingSchedule } from "../hooks/use-upcoming-schedule";
import { getPausedReviews, rescheduleReview, setReviewPaused, setReviewTimeZone, type PausedReviewItem } from "../api";
import { errorMessage } from "../../../shared/api/http";

function phaseLabel(phase: string) {
  return phase.replace(/_/g, " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase());
}

function dateLabel(date: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const stableDate = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(stableDate) + ` · ${timeZone}`;
}

function appointmentLabel(item: UpcomingScheduleItem) {
  if (item.appointmentType === "RETRY" && item.nextRetryAt) {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: item.timeZone,
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(item.nextRetryAt));
  }
  return "All day";
}

function retryDateLabel(instant: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(new Date(instant)) + ` · ${timeZone}`;
}

function relativeDay(daysUntil: number) {
  if (daysUntil === 0) return "Today";
  if (daysUntil === 1) return "Tomorrow";
  return `In ${daysUntil} days`;
}

export type UpcomingScheduleController = ReturnType<typeof useUpcomingSchedule>;

export function SchedulePanel({
  onSelect,
  upcoming,
}: {
  onSelect: (word: Word) => void;
  upcoming: UpcomingScheduleController;
}) {
  const { schedule, loading, loadingMore, error, reload, loadMore } = upcoming;
  const [paused, setPaused] = useState<PausedReviewItem[]>([]);
  const [controlError, setControlError] = useState("");
  const [busyWord, setBusyWord] = useState("");
  const [rescheduleWord, setRescheduleWord] = useState("");
  const timeZoneInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;
    function refreshPaused() {
      if (document.visibilityState !== "visible") return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      void getPausedReviews(request.signal)
        .then((result) => { if (active && !request.signal.aborted) setPaused(result.items); })
        .catch((cause) => { if (active && !request.signal.aborted) setControlError(errorMessage(cause)); });
    }
    refreshPaused();
    const timer = window.setInterval(refreshPaused, 30_000);
    window.addEventListener("focus", refreshPaused);
    document.addEventListener("visibilitychange", refreshPaused);
    return () => {
      active = false; controller?.abort(); window.clearInterval(timer);
      window.removeEventListener("focus", refreshPaused);
      document.removeEventListener("visibilitychange", refreshPaused);
    };
  }, []);
  async function togglePause(wordId: string, value: boolean) {
    setBusyWord(wordId); setControlError("");
    try {
      await setReviewPaused(wordId, value);
      const list = await getPausedReviews(); setPaused(list.items);
      await reload({ limit: 100 });
    } catch (cause) { setControlError(errorMessage(cause)); }
    finally { setBusyWord(""); }
  }
  async function moveReview(event: FormEvent<HTMLFormElement>, wordId: string) {
    event.preventDefault(); const form = event.currentTarget; const date = String(new FormData(form).get("date") ?? "");
    setBusyWord(wordId); setControlError("");
    try { await rescheduleReview(wordId, date); setRescheduleWord(""); await reload({ limit: 100 }); }
    catch (cause) { setControlError(errorMessage(cause)); }
    finally { setBusyWord(""); }
  }
  async function saveTimeZone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusyWord("timezone"); setControlError("");
    const timeZone = timeZoneInput.current?.value.trim() ?? "";
    try { await setReviewTimeZone(timeZone); await reload({ limit: 100 }); }
    catch (cause) { setControlError(errorMessage(cause)); }
    finally { setBusyWord(""); }
  }

  return (
    <section className="panel schedule-panel" aria-labelledby="schedule-heading" aria-busy={loading}>
      <div className="panel-heading">
        <div>
          <span className="eyebrow">YOUR REVIEW PLAN</span>
          <h2 id="schedule-heading">Upcoming words</h2>
          <p>See what is next and how far apart your reviews are scheduled.</p>
        </div>
        <button type="button" className="button button-quiet button-small" onClick={() => void reload()} disabled={loading}>
          Refresh
        </button>
      </div>

      <div className="schedule-explainer">
        Day-based reviews use your local calendar. Short retries show an exact time. The interval is the gap assigned by your review plan.
      </div>
      <form className="schedule-timezone-form" onSubmit={(event) => void saveTimeZone(event)}>
        <label htmlFor="review-time-zone">Review time zone</label><input key={schedule?.timeZone ?? "default"} ref={timeZoneInput} id="review-time-zone" defaultValue={schedule?.timeZone ?? "UTC"} placeholder="America/New_York" required />
        <button className="button button-quiet button-small" disabled={busyWord === "timezone"}>{busyWord === "timezone" ? "Saving…" : "Save time zone"}</button>
      </form>
      {error ? <p className="review-queue-error" role="alert">Schedule could not load: {error}</p> : null}
      {controlError ? <p className="review-queue-error" role="alert">Review controls: {controlError}</p> : null}
      {loading && !schedule ? <p className="review-queue-status">Loading your upcoming reviews…</p> : null}
      {!loading && schedule && !schedule.items.length ? (
        <div className="schedule-empty">
          <strong>No future reviews yet.</strong>
          <span>Practise a saved word to start its review schedule.</span>
        </div>
      ) : null}

      {schedule?.items.length ? (
        <ol className="schedule-timeline">
          {schedule.items.map((item) => (
            <li className="schedule-entry" key={`${item.word.id}:${item.nextReviewDate ?? item.nextRetryAt}`}>
              <span className="schedule-marker" aria-hidden="true" />
              <button type="button" className="schedule-entry-card" onClick={() => onSelect({
                ...item.word,
                languageId: item.word.languageId ?? undefined,
                status: "PUBLISHED",
              })}>
                <span className="schedule-date">
                  <strong>{item.appointmentType === "DAY" && item.nextReviewDate
                    ? dateLabel(item.nextReviewDate, item.timeZone)
                    : item.nextRetryAt
                      ? retryDateLabel(item.nextRetryAt, item.timeZone)
                      : "Scheduled"}</strong>
                  <em>{relativeDay(item.daysUntil)} · {appointmentLabel(item)}</em>
                </span>
                <span className="schedule-word">{item.word.text}</span>
                <span className="schedule-meta">
                  {item.appointmentType === "RETRY"
                    ? "Short retry"
                    : `${phaseLabel(item.phase)} · +${item.intervalDays ?? "—"} day${item.intervalDays === 1 ? "" : "s"}`}
                </span>
              </button>
              <div className="schedule-row-controls">
                <button className="button button-quiet button-small" type="button" disabled={busyWord === item.word.id} onClick={() => void togglePause(item.word.id, true)}>{busyWord === item.word.id ? "Saving…" : "Pause"}</button>
                <button className="button button-quiet button-small" type="button" aria-expanded={rescheduleWord === item.word.id} onClick={() => setRescheduleWord((current) => current === item.word.id ? "" : item.word.id)}>Reschedule</button>
                {rescheduleWord === item.word.id ? <form className="schedule-reschedule-form" onSubmit={(event) => void moveReview(event, item.word.id)}><label>New due date<input type="date" name="date" required /></label><button className="button button-secondary button-small" disabled={busyWord === item.word.id}>Save date</button></form> : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {schedule?.hasMore ? (
        <button type="button" className="button button-quiet button-small schedule-more" onClick={() => void loadMore()} disabled={loadingMore}>
          {loadingMore ? "Loading…" : "Load more upcoming words"}
        </button>
      ) : null}
      <section className="paused-reviews" aria-labelledby="paused-reviews-heading">
        <div className="schedule-subheading"><h3 id="paused-reviews-heading">Paused reviews</h3><span>{paused.length}</span></div>
        {!paused.length ? <p className="review-queue-status">No reviews are paused.</p> : <ul className="paused-review-list">{paused.map((item) => <li key={item.word.id}><div><strong>{item.word.text}</strong><span>{phaseLabel(item.phase)} · Paused {item.pausedAt ? new Date(item.pausedAt).toLocaleDateString() : ""}</span></div><button className="button button-quiet button-small" type="button" disabled={busyWord === item.word.id} onClick={() => void togglePause(item.word.id, false)}>{busyWord === item.word.id ? "Saving…" : "Resume"}</button></li>)}</ul>}
      </section>
    </section>
  );
}
