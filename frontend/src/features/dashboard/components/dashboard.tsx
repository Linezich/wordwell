import type { User } from "../../auth/types";
import type { Word } from "../../vocabulary/types";
import type { ReviewQueue, ReviewQueueGroup } from "../../review-scheduler/types";
import { CardIcon } from "../../../shared/ui/components/icon";
import {
  isPlatformSectionAvailable,
  platformSectionList,
  type PlatformView,
} from "../../navigation/sections";
import { queueWordToWord } from "../../review-scheduler/types";
import { LearningProgress } from "./learning-progress";

export function PlatformHome({
  user,
  onNavigate,
  queue,
  queueLoading,
  queueError,
  onSelectWord,
  onReview,
  onAddCards,
  onRefreshQueue,
}: {
  user: User;
  onNavigate: (view: PlatformView) => void;
  queue: ReviewQueue | null;
  queueLoading: boolean;
  queueError: string | null;
  onSelectWord: (word: Word) => void;
  onReview: () => void;
  onAddCards: () => void;
  onRefreshQueue: () => void;
}) {
  const canUseVocabulary = user.permissions?.includes("vocabulary.view") ?? false;
  const sections = platformSectionList.filter(
    (section) => section.showOnHome && isPlatformSectionAvailable(user, section),
  );

  return (
    <div className="learning-dashboard !gap-6 max-[720px]:!gap-[19px]">
      {canUseVocabulary && <section className="dashboard-actions !grid-cols-12 !gap-[14px] max-[720px]:!gap-[9px]" aria-label="Vocabulary actions">
        <button className="dashboard-action dashboard-action-review !col-span-7 max-[720px]:!col-span-12" type="button" onClick={onReview}>
          <span className="dashboard-action-icon"><CardIcon kind="spark" /></span>
          <span><strong>Review cards</strong><small>Continue with your next available word.</small></span>
          <CardIcon kind="arrow" />
        </button>
        <button className="dashboard-action dashboard-action-add !col-span-5 max-[720px]:!col-span-12" type="button" onClick={onAddCards}>
          <span className="dashboard-action-icon"><CardIcon kind="plus" /></span>
          <span><strong>Add cards</strong><small>Choose new words for your collection.</small></span>
          <CardIcon kind="arrow" />
        </button>
      </section>}

      {canUseVocabulary && <LearningProgress userId={user.id} onViewWords={() => onNavigate("words")} />}

      {canUseVocabulary && <section className="dashboard-review panel" aria-labelledby="dashboard-review-title" aria-busy={queueLoading}>
        <div className="dashboard-review-heading">
          <div>
            <span className="eyebrow">YOUR NEXT CARDS</span>
            <h2 id="dashboard-review-title">Ready to review</h2>
            <p>{queue ? `Today · ${queue.date} · ${queue.timeZone}` : "Your personal review queue"}</p>
          </div>
          <div className="dashboard-review-controls">
            <button className="button button-quiet button-small" type="button" onClick={onRefreshQueue} disabled={queueLoading}>Refresh</button>
            <button className="button button-secondary button-small" type="button" onClick={() => onNavigate("words")}>All words</button>
          </div>
        </div>
        {queueError && <p className="review-queue-error" role="alert">{queueError}</p>}
        {queueLoading && !queue ? (
          <p className="dashboard-queue-message"><span className="spinner" /> Loading your next cards…</p>
        ) : queue ? (
          <div className="dashboard-review-groups !grid-cols-12 !gap-3 !mt-5 max-[1100px]:!gap-3 max-[720px]:!grid-cols-1 max-[720px]:!gap-[9px] max-[720px]:!mt-4">
            <QueuePreviewGroup
              group="scheduled"
              title="Due today"
              queue={queue}
              onSelect={onSelectWord}
              onViewAll={() => onNavigate("words")}
            />
            <QueuePreviewGroup
              group="recovery"
              title="Catch up"
              queue={queue}
              onSelect={onSelectWord}
              onViewAll={() => onNavigate("words")}
            />
            <QueuePreviewGroup
              group="newWords"
              title="New words"
              queue={queue}
              onSelect={onSelectWord}
              onViewAll={() => onNavigate("words")}
            />
          </div>
        ) : !queueError ? (
          <p className="dashboard-queue-message">Your next cards will appear here.</p>
        ) : null}
      </section>}

      <section className="dashboard-sections" aria-labelledby="dashboard-sections-title">
        <div className="dashboard-section-heading">
          <div><span className="eyebrow">EXPLORE</span><h2 id="dashboard-sections-title">Learning areas</h2></div>
          <p>Pick a section whenever you’re ready.</p>
        </div>
        <div className="section-grid !grid-cols-12 !gap-3 max-[720px]:!grid-cols-1 max-[720px]:!gap-[9px]" aria-label="Platform sections">
          {sections.map((section) => (
            <button
              key={section.view}
              className="section-card panel !col-span-6 max-[720px]:!col-span-1"
              data-section={section.view}
              type="button"
              onClick={() => onNavigate(section.view)}
            >
              <span className="section-icon"><CardIcon kind={section.icon} /></span>
              <span className="section-copy">
                <strong>{section.homeTitle ?? section.label}</strong>
                <small>{section.homeDescription ?? section.description}</small>
                <span className={`section-card-meta ${section.placeholder ? "is-upcoming" : "is-ready"}`}>
                  {section.placeholder ? "Coming soon" : "Ready to use"}
                </span>
              </span>
              <span className="section-arrow"><CardIcon kind="arrow" /></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function QueuePreviewGroup({
  group,
  title,
  queue,
  onSelect,
  onViewAll,
}: {
  group: ReviewQueueGroup;
  title: string;
  queue: ReviewQueue;
  onSelect: (word: Word) => void;
  onViewAll: () => void;
}) {
  const page = queue[group];
  const preview = page.items.slice(0, 3);
  const countLabel = `${page.items.length}${page.hasMore ? "+" : ""}`;

  return (
    <section className={`dashboard-review-group !col-span-3 max-[1100px]:!col-span-6 max-[720px]:!col-span-1 ${group === "scheduled" ? "!col-span-6" : ""} ${group === "newWords" ? "max-[1100px]:!col-span-12" : ""} flex min-h-44 min-w-0 flex-col rounded-[20px] border p-5 shadow-[inset_2px_2px_7px_rgba(255,255,255,.9),inset_-5px_-6px_12px_rgba(45,85,67,.08),0_10px_26px_rgba(34,75,49,.08)] transition-[transform,box-shadow] duration-250 ease-out hover:-translate-y-1 hover:shadow-[inset_2px_2px_7px_rgba(255,255,255,.9),inset_-5px_-6px_12px_rgba(45,85,67,.08),0_18px_34px_rgba(34,75,49,.14)] motion-reduce:transition-none motion-reduce:hover:transform-none ${group === "scheduled" ? "bg-[linear-gradient(145deg,#edf6ff,#dcecff)] border-[#b8d3f2]" : group === "recovery" ? "bg-[linear-gradient(145deg,#fff1ef,#ffe0dc)] border-[#efb9b1]" : "bg-[linear-gradient(145deg,#fffbe5,#ffefb5)] border-[#ecd27d]"}`} data-queue-group={group} aria-label={title}>
      <div className="dashboard-review-group-heading flex min-h-[27px] items-center justify-between gap-2">
        <h3 className="m-0 text-[13px] font-bold text-[var(--color-text)]">{title}</h3><span className="queue-count">{countLabel}</span>
      </div>
      {preview.length ? (
        <div className="dashboard-review-words mt-[9px] grid gap-1.5">
          {preview.map((item) => (
            <button className="flex min-h-10 min-w-0 items-center justify-between gap-2 rounded-xl border border-white/70 bg-white/65 px-3 py-2 text-left text-xs text-[var(--color-text)] shadow-[0_3px_10px_rgba(34,75,49,.05)] transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.02] hover:border-white hover:bg-white/90 hover:shadow-[0_8px_16px_rgba(34,75,49,.1)] active:translate-y-0 active:scale-100 motion-reduce:transition-none motion-reduce:hover:transform-none" key={item.word.id} type="button" onClick={() => onSelect(queueWordToWord(item))}>
              <span className="overflow-hidden text-ellipsis whitespace-nowrap text-xs font-semibold">{item.word.text}</span><CardIcon kind="arrow" className="h-3.5 w-3.5 shrink-0 text-[var(--color-muted-text)]" />
            </button>
          ))}
          {(page.hasMore || page.items.length > preview.length) && (
            <button className="dashboard-view-more min-h-[30px] justify-start border-0 bg-transparent px-0.5 py-1 text-left text-xs font-bold text-[var(--color-primary)] hover:bg-transparent hover:underline" type="button" onClick={onViewAll}>See all</button>
          )}
        </div>
      ) : (
        <p className="dashboard-review-empty">Nothing here right now.</p>
      )}
    </section>
  );
}
