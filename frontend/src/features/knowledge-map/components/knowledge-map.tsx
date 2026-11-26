"use client";

import { useEffect, useState } from "react";
import { errorMessage, isAborted } from "../../../shared/api/http";
import { getKnowledgeMap, getKnowledgeMapGroup, type KnowledgeMap, type KnowledgeMapGroup } from "../api";

export function KnowledgeMapPanel() {
  const [map, setMap] = useState<KnowledgeMap | null>(null);
  const [selected, setSelected] = useState<KnowledgeMapGroup | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void getKnowledgeMap(controller.signal)
      .then(setMap)
      .catch((cause: unknown) => { if (!isAborted(cause)) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, []);

  async function openGroup(key: string) {
    setError(null);
    try { setSelected(await getKnowledgeMapGroup(key)); }
    catch (cause) { setError(errorMessage(cause)); }
  }

  if (error) return <section className="panel knowledge-map-panel"><p className="admin-error">{error}</p></section>;
  if (!map) return <section className="panel knowledge-map-panel"><p className="admin-empty">Loading your vocabulary map…</p></section>;

  return (
    <section className="panel knowledge-map-panel" aria-labelledby="knowledge-map-heading">
      <div className="panel-heading">
        <div><span className="eyebrow">YOUR VOCABULARY MAP</span><h2 id="knowledge-map-heading">What your activity shows</h2><p>Practice history and your own familiarity reports are tracked separately.</p></div>
      </div>
      <div className="knowledge-map-summary">
        <span><strong>{map.summary.saved}</strong> saved</span>
        <span><strong>{map.summary.practised}</strong> practised</span>
        <span><strong>{map.summary.notAssessed}</strong> not assessed</span>
        <span><strong>{map.summary.selfReportedKnown.count ?? 0}</strong> marked known</span>
        <span><strong>{map.summary.wantsToLearn.count ?? 0}</strong> to learn</span>
      </div>
      <div className="knowledge-map-groups">
        {map.groups.map((group) => (
          <button type="button" className="knowledge-map-group" key={group.key} onClick={() => void openGroup(group.key)}>
            <strong>{group.label}</strong>
            <span>{group.total} words · {group.saved} saved · {group.practised} practised</span>
          </button>
        ))}
      </div>
      {selected ? (
        <div className="knowledge-map-detail">
          <div className="knowledge-map-detail-heading"><strong>{selected.group}</strong><button type="button" onClick={() => setSelected(null)}>Close</button></div>
          {selected.items.map(({ word, relationship }) => (
            <div className="knowledge-map-word" key={word.id}><span>{word.text}</span><small>{[
              relationship.saved ? "Saved" : "Not saved",
              relationship.assessment === "PRACTISED" ? "Practised" : "Not assessed",
              relationship.selfReportedKnown === true ? "Marked known" : relationship.selfReportedKnown === false ? "Marked not known" : null,
              relationship.wantsToLearn === true ? "Wants to learn" : relationship.wantsToLearn === false ? "Not a current goal" : null,
            ].filter(Boolean).join(" · ")}</small></div>
          ))}
          {!selected.items.length ? <p className="admin-empty">No words in this group.</p> : null}
        </div>
      ) : null}
    </section>
  );
}
