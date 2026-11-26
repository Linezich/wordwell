import { useState } from "react";
import type { PracticeEvent } from "../types";
import { formatDate } from "../../../shared/format";
import { errorMessage } from "../../../shared/api/http";
import { getPracticeEvent } from "../api";
export function HistoryRow({ event }: { event: PracticeEvent }) {
  const [details, setDetails] = useState<PracticeEvent | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const result = event.result ?? {};
  const remembered = result.correct === true;
  const missed = result.correct === false;
  const confidence =
    typeof result.confidence === "string"
      ? result.confidence.toLocaleLowerCase()
      : null;
  const label = remembered
    ? "Remembered"
    : missed
      ? "Needs another look"
      : typeof result.selfAssessment === "string"
        ? result.selfAssessment.replaceAll("_", " ").toLocaleLowerCase()
        : "Practice saved";
  async function loadDetails() {
    if (details || loading) return;
    setLoading(true); setError("");
    try { setDetails(await getPracticeEvent(event.id)); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setLoading(false); }
  }
  return (
    <>
    <article className="history-row flex min-h-[61px] items-center gap-2.5 border-t border-[var(--color-border)]">
      <span
        className={`history-status grid h-[27px] w-[27px] shrink-0 place-items-center rounded-[9px] text-[13px] font-bold ${remembered ? "bg-[var(--color-success-soft)] text-[var(--color-success)]" : missed ? "bg-[var(--color-danger-soft)] text-[var(--color-danger)]" : "bg-[var(--color-background)] text-[var(--color-muted-text)]"}`}
      >
        {remembered ? "✓" : missed ? "↺" : "•"}
      </span>
      <span className="history-detail min-w-0 flex-1">
        <strong className="block text-[11px] font-semibold capitalize text-[var(--color-text)]">{label}</strong>
        <small className="mt-1 block text-[9px] capitalize text-[var(--color-muted-text)]">
          {event.activityType.toLocaleLowerCase()}
          {event.activityType === "RECALL" && confidence
            ? ` · ${confidence} confidence`
            : ""}
          {" · "}
          {formatDate(event.createdAt)}
        </small>
      </span>
      <time className="whitespace-nowrap text-[10px] tabular-nums text-[var(--color-muted-text)]" dateTime={event.createdAt}>
        {new Intl.DateTimeFormat(undefined, {
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(event.createdAt))}
      </time>
    </article>
    <details className="history-event-details mb-1 ml-[35px] border-0 pb-1 text-[10px] text-[var(--color-muted-text)]" onToggle={(toggle) => { if (toggle.currentTarget.open) void loadDetails(); }}>
      <summary className="w-fit cursor-pointer font-semibold text-[var(--color-primary)]">Event details</summary>
      {loading ? <p className="my-2">Loading event…</p> : null}
      {error ? <p className="my-2 text-[var(--color-danger)]" role="alert">{error}</p> : null}
      {details ? <pre className="my-2 max-w-full overflow-auto rounded-md border border-[var(--color-border)] bg-[var(--color-background)] p-[9px] text-[10px] text-[var(--color-text)]">{JSON.stringify({ id: details.id, activityType: details.activityType, payloadVersion: details.payloadVersion, result: details.result, createdAt: details.createdAt }, null, 2)}</pre> : null}
    </details>
    </>
  );
}
