import { useState } from "react";
import { CardIcon } from "../../../shared/ui/components/icon";
import { formatDate } from "../../../shared/format";
import { errorMessage } from "../../../shared/api/http";
import type { InventoryEntry } from "../types";
import type { Word } from "../../vocabulary/types";
import { updateWordLearningStatus, type WordLearningStatus } from "../../word-personal-data/api";
import { WordPersonalData } from "../../word-personal-data/components/word-personal-data";
export function WordCard({
  entry,
  cardIndex,
  selected,
  removing,
  canEditSharedWords,
  onSelect,
  onRemove,
  onEditSharedWord,
}: {
  entry: InventoryEntry;
  cardIndex: number;
  selected: boolean;
  removing: boolean;
  canEditSharedWords: boolean;
  onSelect: (word: Word) => void;
  onRemove: (word: Word) => void;
  onEditSharedWord: (word: Word) => void;
}) {
  const { word, createdAt } = entry;
  const initial = Array.from(word.text.trim())[0]?.toLocaleUpperCase() ?? "?";
  const initialStatus: WordLearningStatus = entry.selfReportedKnown === true
    ? "ALREADY_KNOW"
    : entry.wantsToLearn === true ? "LEARNING" : "NOT_REVIEWED";
  const [learningStatus, setLearningStatus] = useState(initialStatus);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  async function changeLearningStatus(status: WordLearningStatus) {
    if (status === learningStatus || savingStatus) return;
    const previous = learningStatus;
    setLearningStatus(status);
    setSavingStatus(true);
    setStatusError(null);
    try {
      await updateWordLearningStatus(word.id, status);
      window.dispatchEvent(new Event("vocabulary:learning-status-change"));
    } catch (cause) {
      setLearningStatus(previous);
      setStatusError(errorMessage(cause, "Could not update this word’s learning status."));
    } finally {
      setSavingStatus(false);
    }
  }

  const statusOptions: Array<{ value: WordLearningStatus; label: string }> = [
    { value: "NOT_REVIEWED", label: "Not reviewed" },
    { value: "ALREADY_KNOW", label: "Already know" },
    { value: "LEARNING", label: "Learning" },
  ];
  const cardTemplates = [
    "bg-[linear-gradient(145deg,#edf6ff,#dcecff)] border-[#b8d3f2] shadow-[inset_2px_2px_7px_rgba(255,255,255,.92),inset_-5px_-6px_12px_rgba(83,137,197,.12),0_8px_24px_rgba(54,104,167,.1)]",
    "bg-[linear-gradient(145deg,#fff1ef,#ffe0dc)] border-[#efb9b1] shadow-[inset_2px_2px_7px_rgba(255,255,255,.92),inset_-5px_-6px_12px_rgba(190,76,64,.1),0_8px_24px_rgba(176,73,62,.1)]",
    "bg-[linear-gradient(145deg,#fffbe5,#ffefb5)] border-[#ecd27d] shadow-[inset_2px_2px_7px_rgba(255,255,255,.95),inset_-5px_-6px_12px_rgba(203,155,25,.12),0_8px_24px_rgba(184,139,26,.1)]",
    "bg-[linear-gradient(145deg,#effcf8,#d9f2e9)] border-[#afdcca] shadow-[inset_2px_2px_7px_rgba(255,255,255,.92),inset_-5px_-6px_12px_rgba(48,141,108,.1),0_8px_24px_rgba(42,122,95,.1)]",
    "bg-[linear-gradient(145deg,#f7f1ff,#eadcff)] border-[#d5bff0] shadow-[inset_2px_2px_7px_rgba(255,255,255,.92),inset_-5px_-6px_12px_rgba(123,82,174,.1),0_8px_24px_rgba(109,73,158,.1)]",
  ];
  // Keep a balanced rhythm across a page: four primary cards, then supporting variants.
  const template = cardTemplates[[0, 0, 0, 0, 1, 1, 1, 1, 2][cardIndex % 9] ?? 0];
  return (
    <article className={`word-card group relative col-span-1 flex min-h-[212px] min-w-0 flex-col justify-between rounded-[22px] border p-5 text-[var(--color-text)] shadow-[0_8px_24px_rgba(34,75,49,.055)] transition-[transform,border-color,box-shadow,background,opacity,filter] duration-300 ease-out hover:z-10 hover:-translate-y-2 hover:scale-[1.045] hover:brightness-[1.025] hover:shadow-[inset_2px_2px_7px_rgba(255,255,255,.9),inset_-5px_-6px_12px_rgba(43,86,65,.08),0_22px_44px_rgba(34,75,49,.17)] focus-within:z-10 focus-within:outline-2 focus-within:outline-[var(--color-primary)] focus-within:outline-offset-2 max-[720px]:min-h-[204px] max-[520px]:min-h-[196px] motion-reduce:transition-none motion-reduce:hover:transform-none ${template} ${selected ? "border-[var(--color-primary)] shadow-[0_0_0_3px_var(--color-primary-soft),inset_2px_2px_7px_rgba(255,255,255,.9),0_18px_36px_rgba(34,75,49,.12)]" : ""}`}>
      <button
        className="word-card-main flex min-h-16 w-full cursor-pointer items-center border-0 bg-transparent p-0 text-left hover:bg-transparent focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2"
        onClick={() => onSelect(word)}
        aria-label={`Practice ${word.text}`}
      >
        <span className="grid h-12 w-12 flex-none place-items-center rounded-2xl bg-[var(--color-primary-soft)] font-serif text-xl font-semibold text-[var(--color-primary)] shadow-[inset_0_0_0_1px_rgba(66,128,86,.1)]" aria-hidden="true">{initial}</span>
        <span className="word-card-copy ml-3 min-w-0 flex-1">
          <strong className="block overflow-hidden text-ellipsis whitespace-nowrap text-[17px] font-semibold leading-[1.25] text-[var(--color-text)]">{word.text}</strong>
          <small className="mt-1.5 block overflow-hidden text-ellipsis whitespace-nowrap text-xs text-[var(--color-muted-text)]">{word.level || `Saved ${formatDate(createdAt)}`}</small>
        </span>
        <span className="word-arrow ml-2 grid h-7 w-7 flex-none place-items-center rounded-md text-[var(--color-muted-text)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--color-primary)] motion-reduce:group-hover:translate-x-0">
          <CardIcon kind="arrow" className="h-[15px] w-[15px]" />
        </span>
      </button>
      <fieldset className="mt-4 min-w-0 border-0 border-t border-[var(--color-border)] p-0 pt-3">
        <legend className="sr-only">Learning status for {word.text}</legend>
        <div className="grid grid-cols-3 gap-1.5" aria-busy={savingStatus}>
          {statusOptions.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className={`min-h-9 min-w-0 rounded-md px-1 text-[10px] font-semibold leading-tight transition-[transform,box-shadow,background-color,color] duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-primary)] hover:-translate-y-0.5 hover:scale-[1.04] hover:shadow-[0_5px_12px_rgba(34,75,49,.12)] active:translate-y-0 active:scale-100 disabled:cursor-wait disabled:hover:translate-y-0 disabled:hover:scale-100 disabled:hover:shadow-none motion-reduce:transition-none motion-reduce:hover:transform-none sm:px-2 sm:text-[11px] ${learningStatus === value ? "bg-[var(--color-primary)] text-[var(--color-primary-text)]" : "bg-[var(--color-background)] text-[var(--color-muted-text)] hover:bg-[var(--color-hover-surface)] hover:text-[var(--color-text)]"}`}
              aria-pressed={learningStatus === value}
              disabled={savingStatus || removing}
              onClick={() => void changeLearningStatus(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {statusError ? <p className="mt-1 text-xs text-[var(--color-danger)]" role="alert">{statusError}</p> : null}
      </fieldset>
      <div className="word-card-actions mt-3 flex min-h-[34px] flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 border-t border-[var(--color-border)] pt-3">
        <WordPersonalData wordId={word.id} wordText={word.text} />
        {canEditSharedWords ? <button className="word-personal-toggle min-h-8 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-[9px] text-[11px] font-semibold text-[var(--color-text)] transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.04] hover:border-[var(--color-primary)] hover:bg-[var(--color-hover-surface)] hover:shadow-[0_5px_12px_rgba(34,75,49,.1)] active:translate-y-0 active:scale-100 motion-reduce:transition-none motion-reduce:hover:transform-none" type="button" onClick={() => onEditSharedWord(word)}>Edit shared word</button> : null}
        <button
          className="remove-word min-h-8 flex-none cursor-pointer border-0 bg-transparent px-1 text-[11px] text-[var(--color-danger)] opacity-100 transition-[transform,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.04] hover:bg-[#fff0ed] active:translate-y-0 active:scale-100 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2 motion-reduce:transition-none motion-reduce:hover:transform-none"
          disabled={removing}
          onClick={() => onRemove(word)}
          aria-label={`Remove ${word.text} from your list`}
        >
          {removing ? "Removing…" : "Remove"}
        </button>
      </div>
    </article>
  );
}
