import { CardIcon } from "../../../shared/ui/components/icon";
import type { Word } from "../types";
import { queueWordToWord, type ReviewQueue } from "../../review-scheduler/types";

export function WordStudyHome({
  queue,
  loading,
  error,
  onStart,
  onManage,
  onRefresh,
}: {
  queue: ReviewQueue | null;
  loading: boolean;
  error: string | null;
  onStart: (word: Word) => void;
  onManage: () => void;
  onRefresh: () => void;
}) {
  const groups = queue
    ? [queue.scheduled, queue.recovery, queue.newWords]
    : [];
  const firstWord = groups.flatMap((group) => group.items)[0];
  const visibleCount = groups.reduce((count, group) => count + group.items.length, 0);
  const hasMore = groups.some((group) => group.hasMore);
  const ready = visibleCount > 0 || hasMore;

  return (
    <section className="word-study-home" aria-labelledby="word-study-title" aria-busy={loading}>
      <section className="word-study-intro">
        <span className="eyebrow">YOUR VOCABULARY SPACE</span>
        <h1 id="word-study-title">Make a few words <em>stick.</em></h1>
        <p>A calm place to practise what you’ve learned, one card at a time.</p>
      </section>

      <div className="word-study-content">
        <section className={`word-study-start${ready ? "" : " is-empty"}`} aria-labelledby="word-study-start-title">
          <div className="word-study-art" aria-hidden="true">
            <div className="word-study-art-card word-study-art-card-back" />
            <div className="word-study-art-card word-study-art-card-middle" />
            <div className="word-study-art-card word-study-art-card-front">
              <span>WORD CARD</span>
              <i /><i /><i />
              <b>✳</b>
            </div>
          </div>
          <div className="word-study-start-copy">
            <span className="eyebrow">TODAY’S SESSION</span>
            <h2 id="word-study-start-title">
              {loading && !queue ? "Getting your cards ready…" : ready ? "Ready when you are" : "You’re all caught up"}
            </h2>
            <p>
              {loading && !queue
                ? "Your review cards are on their way."
                : ready
                  ? `${visibleCount}${hasMore ? "+" : ""} cards are ready in your review plan.`
                  : "There are no words waiting for review right now. Add a word whenever you’re ready."}
            </p>
            {queue ? (
              <div className="word-study-counts" aria-label="Cards ready by type">
                <span><strong>{queue.scheduled.items.length}{queue.scheduled.hasMore ? "+" : ""}</strong> due</span>
                <span><strong>{queue.recovery.items.length}{queue.recovery.hasMore ? "+" : ""}</strong> catch up</span>
                <span><strong>{queue.newWords.items.length}{queue.newWords.hasMore ? "+" : ""}</strong> new</span>
              </div>
            ) : null}
            {ready ? (
              <button
                className="button button-primary word-study-start-button"
                type="button"
                disabled={loading || !firstWord}
                onClick={() => firstWord && onStart(queueWordToWord(firstWord))}
              >
                Start reviewing <CardIcon kind="arrow" />
              </button>
            ) : null}
          </div>
        </section>

        {error ? (
          <div className="word-study-error" role="alert">
            <span>{error}</span>
            <button className="button button-secondary button-small" type="button" onClick={onRefresh} disabled={loading}>
              Try again
            </button>
          </div>
        ) : null}

        <button className="word-study-manage" type="button" onClick={onManage}>
          <span className="word-study-manage-icon"><CardIcon kind="book" /></span>
          <span><strong>My word collection</strong><small>Add words or choose a specific card</small></span>
          <CardIcon kind="arrow" />
        </button>
      </div>
    </section>
  );
}
