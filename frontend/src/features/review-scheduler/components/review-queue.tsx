"use client";

import type { Word } from "../../vocabulary/types";
import type { DailySelection } from "../api";
import { queueWordToWord, type ReviewQueue, type ReviewQueueGroup, type ReviewQueueItem } from "../types";

const groups: Array<{ key: ReviewQueueGroup; title: string; description: string }> = [
  { key: "scheduled", title: "Due today", description: "Your scheduled reviews for today." },
  { key: "newWords", title: "New words", description: "Words you marked Learning that have not entered the review cycle." },
  { key: "recovery", title: "Catch up", description: "Overdue reviews, kept separate from today’s schedule." },
];

function intervalLabel(item: ReviewQueueItem) {
  if (item.phase === "NEW") return "Start learning";
  if (item.phase === "RETRY") return "Short retry";
  if (item.intervalDays === null) return "Review";
  return String(item.intervalDays) + " day" + (item.intervalDays === 1 ? "" : "s");
}

export function ReviewQueuePanel({
  queue,
  loading,
  loadingMore,
  error,
  onSelect,
  onReload,
  onLoadMore,
  dailySelection,
  dailyLoading,
  dailyError,
}: {
  queue: ReviewQueue | null;
  loading: boolean;
  loadingMore: ReviewQueueGroup | null;
  error: string | null;
  onSelect: (word: Word) => void;
  onReload: () => void;
  onLoadMore: (group: ReviewQueueGroup) => void;
  dailySelection: DailySelection["selection"];
  dailyLoading: boolean;
  dailyError: string | null;
}) {
  return (
    <section className="panel review-queue-panel" aria-labelledby="review-queue-heading" aria-busy={loading}>
      <div className="panel-heading">
        <div>
          <span className="eyebrow">YOUR REVIEW PLAN</span>
          <h2 id="review-queue-heading">What to practise</h2>
          <p>{queue ? "Today · " + queue.date + " · " + queue.timeZone : "Your saved words, organized for practice."}</p>
        </div>
        <button type="button" className="button button-quiet button-small" onClick={onReload} disabled={loading}>
          Refresh
        </button>
      </div>
      {error ? <p className="review-queue-error" role="alert">{error}</p> : null}
      {loading && !queue ? <p className="review-queue-status">Loading your review plan…</p> : null}
      {!loading && !error && queue && groups.every(({ key }) => queue[key].items.length === 0) ? (
        <p className="review-queue-status">Nothing in the review queue yet. Mark words as Learning in your saved list to add them.</p>
      ) : null}
      {queue ? (
        <div className="review-queue-groups">
          {groups.map(({ key, title, description }) => {
            const page = queue[key];
            return (
              <section className="review-queue-group" key={key} aria-label={title}>
                <div className="review-queue-group-heading">
                  <div>
                    <h3>{title}</h3>
                    <p>{description}</p>
                  </div>
                  <span className="queue-count">{page.items.length}{page.hasMore ? "+" : ""}</span>
                </div>
                {page.items.length ? (
                  <div className="review-queue-words">
                    {page.items.map((item) => (
                      <button key={item.word.id} type="button" className="review-queue-word" onClick={() => onSelect(queueWordToWord(item))}>
                        <span>{item.word.text}</span>
                        <small>{intervalLabel(item)}</small>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="review-queue-empty">No words here right now.</p>
                )}
                {page.hasMore ? (
                  <button type="button" className="button button-quiet button-small queue-more" onClick={() => onLoadMore(key)} disabled={loadingMore === key}>
                    {loadingMore === key ? "Loading…" : "Load more"}
                  </button>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : null}
      <section className="review-queue-group daily-extras" aria-label="Daily extra words" aria-busy={dailyLoading}>
        <div className="review-queue-group-heading">
          <div>
            <h3>Daily extras</h3>
            <p>Up to 25 opted-in words from new vocabulary, overdue recovery, and future adaptive reviews. Words practised today, due today, or paused are excluded. Ratings affect selection odds, but no specific overdue word is guaranteed to appear.</p>
          </div>
          <span className="queue-count">{dailySelection?.items.length ?? 0}</span>
        </div>
        {dailyError ? <p className="review-queue-error" role="alert">{dailyError}</p> : null}
        {dailyLoading && !dailySelection ? <p className="review-queue-status">Preparing today’s extras…</p> : null}
        {dailySelection?.items.length ? (
          <div className="review-queue-words">
            {dailySelection.items.map(({ word, phase }) => (
              <button key={word.id} type="button" className="review-queue-word" onClick={() => onSelect({
                id: word.id,
                text: word.text,
                languageId: word.languageId ?? undefined,
                level: word.level,
                status: "PUBLISHED",
              })}>
                <span>{word.text}</span>
                <small>{phase === "NEW" ? "New" : phase === "ADAPTIVE" ? "Adaptive" : "Recovery"}</small>
              </button>
            ))}
          </div>
        ) : !dailyLoading && !dailyError ? (
          <p className="review-queue-empty">No extra words are eligible today.</p>
        ) : null}
      </section>
    </section>
  );
}
