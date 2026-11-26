"use client";

import { useQuery } from "@tanstack/react-query";
import { getKnowledgeMap, knowledgeMapKeys } from "../../knowledge-map/api";

export function LearningProgress({ userId, onViewWords }: { userId: string; onViewWords: () => void }) {
  const progress = useQuery({
    queryKey: knowledgeMapKeys.all(userId),
    queryFn: ({ signal }) => getKnowledgeMap(signal),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });

  const summary = progress.data?.summary;
  const total = summary?.saved ?? 0;
  const known = Math.min(total, summary?.selfReportedKnown.count ?? 0);
  const learning = Math.min(Math.max(0, total - known), summary?.wantsToLearn.count ?? 0);
  const notReviewed = Math.max(0, total - known - learning);
  const categorized = known + learning;
  const percentage = total ? Math.round((categorized / total) * 100) : 0;

  return (
    <section className="learning-progress panel" aria-labelledby="learning-progress-title" aria-busy={progress.isLoading}>
      <div className="learning-progress-heading">
        <div>
          <span className="eyebrow">YOUR PROGRESS</span>
          <h2 id="learning-progress-title">Words by stage</h2>
          <p>See what still needs a decision and what you’re working on.</p>
        </div>
        <button className="button button-quiet button-small" type="button" onClick={onViewWords}>Manage words</button>
      </div>

      {progress.isLoading ? (
        <p className="learning-progress-message">Loading your progress…</p>
      ) : progress.isError ? (
        <div className="learning-progress-message" role="status">
          <span>Progress is temporarily unavailable.</span>
          <button className="button button-quiet button-small" type="button" onClick={() => void progress.refetch()}>Try again</button>
        </div>
      ) : total === 0 ? (
        <div className="learning-progress-empty">
          <p>Your saved words will appear here. Add a few cards, then choose which ones you want to learn.</p>
          <button className="button button-secondary button-small" type="button" onClick={onViewWords}>Choose words</button>
        </div>
      ) : (
        <>
          <div className="learning-progress-meter-copy"><span>Learning plan set</span><strong>{categorized} <span>of</span> {total}</strong></div>
          <div className="learning-progress-track" role="progressbar" aria-label="Words assigned to a learning stage" aria-valuemin={0} aria-valuemax={total} aria-valuenow={categorized}>
            <i style={{ width: `${percentage}%` }} />
          </div>
          <div className="learning-progress-stages">
            <div className="learning-progress-stage" data-stage="untouched"><span>Not reviewed</span><strong>{notReviewed}</strong></div>
            <div className="learning-progress-stage" data-stage="learning"><span>Learning</span><strong>{learning}</strong></div>
            <div className="learning-progress-stage" data-stage="known"><span>Already know</span><strong>{known}</strong></div>
            <div className="learning-progress-stage" data-stage="practised"><span>Practised once or more</span><strong>{summary?.practised ?? 0}</strong></div>
          </div>
        </>
      )}
    </section>
  );
}
