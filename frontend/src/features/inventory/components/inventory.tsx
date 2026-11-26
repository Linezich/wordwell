"use client";
import { useRef } from "react";
import { CardIcon } from "../../../shared/ui/components/icon";
import { Notice } from "../../../shared/ui/components/notice";
import type { useInventory } from "../hooks/use-inventory";
import type { Word } from "../../vocabulary/types";
import { WordCard } from "./word-card";
export function Inventory({
  inventory,
  selectedWordId,
  onSelect,
  onRemoved,
  onOpenCatalog,
  canEditSharedWords,
  onEditSharedWord,
}: {
  inventory: ReturnType<typeof useInventory>;
  selectedWordId: string | null;
  onSelect: (word: Word) => void;
  onRemoved: (word: Word) => void;
  onOpenCatalog: () => void;
  canEditSharedWords: boolean;
  onEditSharedWord: (word: Word) => void;
}) {
  const { data, loading, error, query, search, goTo, reload, remove: removeSavedWord, removingId, removeError } = inventory;
  const busy = useRef(false);
  const page = data.pagination;
  async function remove(word: Word) {
    if (
      busy.current ||
      !window.confirm(
        `Remove “${word.text}” from your list? Practice history and your private details will be kept if you save it again.`,
      )
    )
      return;
    busy.current = true;
    try {
      await removeSavedWord(word.id);
      onRemoved(word);
    } catch {
      // The query mutation exposes its error below.
    } finally {
      busy.current = false;
    }
  }
  return (
    <section
      className="panel inventory-panel mx-auto w-full min-w-0 max-w-[1280px] !rounded-[28px] !border !border-[rgba(184,205,190,.75)] !bg-[linear-gradient(145deg,rgba(255,255,255,.98),rgba(244,249,243,.98))] !p-7 !shadow-[0_24px_70px_rgba(43,77,55,.09)] max-[720px]:!rounded-[22px] max-[720px]:!p-5 max-[520px]:!p-4"
      aria-labelledby="inventory-heading"
      aria-busy={loading}
    >
      <div className="flex min-h-[66px] items-end justify-between gap-6 max-[600px]:items-stretch max-[600px]:flex-col">
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.16em] text-[var(--color-primary)]"><span className="size-2 rounded-full bg-[var(--color-primary)] shadow-[0_0_0_4px_var(--color-primary-soft)]" /> Your vocabulary</div>
          <h2 className="!font-sans !text-[clamp(1.7rem,3vw,2.35rem)] !font-semibold !leading-none !tracking-[-.04em]" id="inventory-heading">Words to remember</h2>
          <p className="!mt-2 !max-w-[48rem] !text-sm !leading-6 !text-[var(--color-muted-text)]">Choose what deserves your attention next. Learning words are added to your review queue.</p>
        </div>
        <button className="button button-primary !min-h-11 shrink-0 !rounded-xl !px-5 !shadow-[0_10px_22px_rgba(43,115,73,.18)] transition-[transform,box-shadow] duration-200 hover:!-translate-y-1 hover:!shadow-[0_16px_28px_rgba(43,115,73,.26)] max-[600px]:self-start" onClick={onOpenCatalog}>
          <CardIcon kind="plus" />
          Add words
        </button>
      </div>
      <div className="mt-7 mb-6 flex items-center justify-between gap-4 max-[600px]:mt-5 max-[600px]:mb-5 max-[600px]:items-stretch max-[600px]:flex-col">
        <div className="flex h-12 w-full max-w-[620px] items-center gap-3 rounded-2xl border border-[var(--color-border)] bg-white px-4 text-[var(--color-muted-text)] shadow-[0_6px_18px_rgba(43,77,55,.05)] transition-[border-color,box-shadow] focus-within:border-[var(--color-primary)] focus-within:shadow-[0_0_0_4px_var(--color-primary-soft),0_8px_22px_rgba(43,77,55,.08)] max-[600px]:max-w-full">
          <CardIcon kind="search" className="h-4 w-4 shrink-0" />
          <input
            aria-label="Search saved words"
            placeholder="Search your words…"
            className="w-[60px] min-w-0 flex-1 border-0 bg-transparent text-sm text-[var(--color-text)] outline-none placeholder:text-[var(--color-muted-text)] focus-visible:outline-none"
            value={query.search}
            onChange={(event) => search(event.target.value)}
          />
        </div>
        <span className="result-total inline-flex w-fit items-center rounded-full bg-[var(--color-primary-soft)] px-3 py-1.5 text-xs font-semibold tabular-nums text-[var(--color-primary)] max-[600px]:self-end" aria-live="polite">{page.total} {page.total === 1 ? "word" : "words"}</span>
      </div>
      <Notice
        value={
          error || removeError
            ? { tone: "error", text: error || removeError || "" }
            : null
        }
      />
      {error && (
        <button className="button button-secondary" onClick={reload}>
          Retry loading words
        </button>
      )}
      {loading ? (
        <div className="loading-state">
          <span className="spinner" />
          Loading your words…
        </div>
      ) : !error && data.items.length === 0 ? (
        <div className="empty-state !min-h-[200px]">
          <div className="empty-illustration">
            <CardIcon kind="book" />
          </div>
          <h3>{query.search ? "No matches found" : "Your list starts here"}</h3>
          <p>
            {query.search
              ? "Try another spelling or clear your search."
              : "Save a word from the shared catalog to begin."}
          </p>
          {!query.search && (
            <button className="button button-secondary" onClick={onOpenCatalog}>
              Explore words
            </button>
          )}
        </div>
      ) : (
        !error && (
          <>
            <div className="word-grid !grid !min-w-0 !grid-cols-[repeat(auto-fit,minmax(300px,1fr))] !gap-4 max-[720px]:!grid-cols-1 max-[720px]:!gap-3">
              {data.items.map((entry, index) => (
                <WordCard
                  key={entry.word.id}
                  entry={entry}
                  cardIndex={index}
                  selected={selectedWordId === entry.word.id}
                  removing={removingId !== null}
                  canEditSharedWords={canEditSharedWords}
                  onSelect={onSelect}
                  onRemove={(word) => void remove(word)}
                  onEditSharedWord={onEditSharedWord}
                />
              ))}
            </div>
            <div className="pagination mt-5 flex items-center justify-between border-t border-[var(--color-border)] pt-4 text-xs tabular-nums text-[var(--color-muted-text)]">
              <span>
                {page.total === 0 ? 0 : page.offset + 1}–
                {Math.min(page.offset + data.items.length, page.total)} of{" "}
                {page.total}
              </span>
              <div className="pagination-actions flex gap-[7px]">
                <button
                  className="button button-quiet !min-h-8 !px-[11px] !text-[10px]"
                  aria-label="Previous page"
                  disabled={page.offset === 0}
                  onClick={() => goTo(page.offset - page.limit)}
                >
                  Previous
                </button>
                <button
                  className="button button-quiet !min-h-8 !px-[11px] !text-[10px]"
                  aria-label="Next page"
                  disabled={!page.hasMore}
                  onClick={() => goTo(page.offset + page.limit)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )
      )}
    </section>
  );
}
